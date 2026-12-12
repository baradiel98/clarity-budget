import {
  addDays, diffDays, formatShortDate, type Account, type Cents, type ColumnMapping, type DateFormat, type DecimalSeparator, type ID, type ISODate,
  type ImportBatch, type OccurrenceException, type RecurringItem, type SignConvention, type Transaction, tr } from '@clarity/shared';
import {
  balanceAsOfDate, buildMerchantMemory, pendingMatches, pendingPartialMatches, postedBalance, cleanMerchant, expandOccurrences, merchantKey, normalizeDescription, similarity,
  suggestOccurrenceLink, type Occurrence,
} from '@clarity/engine';
import { CARD_PAYMENT_RE, REFUND_RE, TRANSFER_RE, cardPaymentEvidence, suggestCategory, type CategorySource } from './categorize';
import { statementReturnOptions, type StatementReturnOption } from './statementReturns';
import { dataRows } from './mapping';
import { parseStatementAmount, parseStatementDate } from './normalize';
import { MAX_IMPORT_ROWS, type RawTable } from './parsers';
import { feeOfLeg, findMatchCandidates, type MatchCandidate } from './matching';

export type CandidateKind = 'expense' | 'income' | 'refund' | 'transfer';
export type Confidence = 'high' | 'medium' | 'low';

export interface ImportCandidate {
  rowNumber: number;
  date: ISODate;
  /** Signed effect on the target account (after sign convention). */
  amountCents: Cents;
  rawDescription: string;
  merchant: string;
  balanceCents: Cents | null;
  externalId: string | null;
  kind: CandidateKind;
  /** Suggested; the user picks the other account in review before it can be imported as a transfer. */
  looksLikeTransfer: boolean;
  categoryId: ID | null;
  categorySource: CategorySource;
  confidence: Confidence;
  reasons: string[];
  duplicate: { level: 'exact' | 'likely'; txId: ID; reason: string } | null;
  /**
   * Phase 4A.5.12: existing transactions this row could be (see findMatchCandidates), best first. Non-empty means the
   * row can't be imported until the user picks one (linked, nothing added) or confirms it's a different transaction.
   */
  matchCandidates: MatchCandidate[];
  repeatInFile: boolean;
  /**
   * A scheduled item this row may pay. Phase 4A.9: `strong` (selected by default) only with evidence beyond amount and
   * date (`evidence`: the item's name in the description, or the same payee linked to it before) and no equally good
   * alternative; otherwise a suggestion the user must tick. (Optional fields: reviews built before 4A.9 lack them.)
   */
  occurrenceMatch: { key: string; recurringId: ID; originalDate: ISODate; name: string; date?: ISODate; strong?: boolean; evidence?: 'name' | 'history' | null; ambiguous?: boolean } | null;
  /** Default decision for the review screen. The user can change it. */
  include: boolean;
  /**
   * Phase 4A.8 (N4): for a row that looks like a payment to a credit card, the one card its description names (by the
   * account's name or a card network only that card has), as a suggestion; null when none or several could be meant.
   */
  suggestedOtherAccountId?: ID | null;
  /**
   * Phase 4A.8 (N1): payment rows of THIS statement this row could be the return of (statementReturnOptions). Non-empty
   * means the row isn't selected until the user says whether it is that return or a separate transaction.
   */
  statementReturnOf?: StatementReturnOption[];
}

export interface ImportRowError {
  rowNumber: number;
  raw: string;
  reason: string;
}

export interface ImportSettings {
  hasHeader: boolean;
  columns: ColumnMapping;
  dateFormat: DateFormat;
  decimalSeparator: DecimalSeparator;
  signConvention: SignConvention;
}

export interface PreviewContext {
  account: Account;
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  recurring: readonly RecurringItem[];
  exceptions: readonly OccurrenceException[];
  importBatches: readonly ImportBatch[];
  fileHash: string;
  today: ISODate;
  /** Phase 10K: the user's categories, so keyword rules suggest only ones that exist (and aren't archived). */
  categories: readonly { id: ID; archived: boolean }[];
}

export interface ReconciliationPreview {
  statementBalanceCents: Cents;
  statementDate: ISODate;
  /** App balance on that date if the included rows are imported. */
  appBalanceCents: Cents;
  differenceCents: Cents;
  /** Whether the file's running balance column agrees with its amounts. */
  runningBalanceConsistent: boolean | null;
  note?: string;
  /** Phase 4A.5.9: sets of pending items that add up exactly to the difference (possibly cleared at the bank). */
  pendingMatches?: Pick<Transaction, 'id' | 'date' | 'merchant' | 'kind' | 'amountCents'>[][];
  /** Phase 4A.5.9: pending items in the same direction that could explain part of the difference. */
  pendingPartial?: Pick<Transaction, 'id' | 'date' | 'merchant' | 'kind' | 'amountCents'>[];
}

export interface ImportPreview {
  candidates: ImportCandidate[];
  errors: ImportRowError[];
  skippedBlank: number;
  fileAlreadyImported: ImportBatch | null;
  dateRange: { from: ISODate; to: ISODate } | null;
  runningBalanceConsistent: boolean | null;
  truncated: boolean;
}

const cell = (cells: readonly string[], i: number | undefined) => (i === undefined ? '' : (cells[i] ?? '').trim());

/** Amount as written in the file: signed column, or credit − debit. */
function rawAmount(cells: readonly string[], c: ColumnMapping, dec: DecimalSeparator): Cents | null | 'empty' {
  if (c.amount !== undefined) {
    const v = cell(cells, c.amount);
    return v === '' ? 'empty' : parseStatementAmount(v, dec);
  }
  const d = cell(cells, c.debit);
  const cr = cell(cells, c.credit);
  if (d === '' && cr === '') return 'empty';
  const dv = d === '' ? 0 : parseStatementAmount(d, dec);
  const cv = cr === '' ? 0 : parseStatementAmount(cr, dec);
  if (dv === null || cv === null) return null;
  return Math.abs(cv) - Math.abs(dv);
}

/** Does the running-balance column agree with the amounts (in file order, either direction)? */
export function runningBalanceCheck(rows: readonly { amount: Cents; balance: Cents | null; date: ISODate }[]): boolean | null {
  const withBal = rows.filter((r) => r.balance !== null) as { amount: Cents; balance: Cents; date: ISODate }[];
  if (withBal.length < 3) return null;
  const ascending = withBal[0]!.date <= withBal[withBal.length - 1]!.date;
  let ok = 0;
  let total = 0;
  for (let i = 1; i < withBal.length; i++) {
    const prev = withBal[i - 1]!;
    const cur = withBal[i]!;
    total++;
    if (ascending ? cur.balance === prev.balance + cur.amount : prev.balance === cur.balance + prev.amount) ok++;
  }
  return ok / total >= 0.9;
}

/** Choose the sign convention: running balance first, then account-type heuristics. */
export function suggestSignConvention(table: RawTable, s: Omit<ImportSettings, 'signConvention'>, account: Account): { convention: SignConvention; reason: string } {
  const rows: { amount: Cents; balance: Cents | null; date: ISODate }[] = [];
  for (const { cells } of dataRows(table, s.hasHeader)) {
    const a = rawAmount(cells, s.columns, s.decimalSeparator);
    const d = parseStatementDate(cell(cells, s.columns.date), s.dateFormat);
    const b = s.columns.balance !== undefined ? parseStatementAmount(cell(cells, s.columns.balance), s.decimalSeparator) : null;
    if (typeof a === 'number' && d) rows.push({ amount: a, balance: b, date: d });
  }
  if (s.columns.balance !== undefined) {
    if (runningBalanceCheck(rows)) return { convention: 'as_is', reason: tr('The running balance in the file matches the amounts as written.', 'El saldo acumulado del archivo coincide con los montos tal como están escritos.') };
    if (runningBalanceCheck(rows.map((r) => ({ ...r, amount: -r.amount })))) {
      return { convention: 'invert', reason: tr('The running balance only matches if amounts are reversed, so purchases are shown as positive in this file.', 'El saldo acumulado solo coincide si los montos se invierten, así que en este archivo las compras aparecen como positivas.') };
    }
  }
  if (account.type === 'credit_card' && rows.length > 0) {
    const positive = rows.filter((r) => r.amount > 0).length;
    if (positive / rows.length >= 0.6) return { convention: 'invert', reason: tr('Most amounts are positive, which on a card statement usually means purchases. Check a few rows.', 'La mayoría de los montos son positivos, lo que en un estado de cuenta de tarjeta suele significar compras. Revisa algunas filas.') };
  }
  return { convention: 'as_is', reason: tr('Negative amounts are treated as money out.', 'Los montos negativos se tratan como dinero que sale.') };
}

/**
 * The existing transaction a statement row already IS (re-importing the same statement): the same bank transaction
 * id; or a transaction imported from the same row (date, amount and description as on the statement); or one
 * linked to the same row in an earlier import (Phase 4A.5.10). Phase 4A.5.14: compared with the row's own date and
 * amount as recorded at import/link time, so editing the transaction afterwards never makes the row look new.
 * `consumed` (ids already claimed by earlier rows of the same file) keeps two identical rows two. Used by the preview
 * and, again with the current data, by the data layer at commit.
 */
export function findExactDuplicate(p: { date: ISODate; amountCents: Cents; rawDescription: string; externalId?: string | null }, acctTx: readonly Transaction[], consumed: ReadonlySet<ID>): Transaction | undefined {
  const norm = normalizeDescription(p.rawDescription);
  return acctTx.find(
    (t) =>
      !consumed.has(t.id) &&
      ((p.externalId && (t.provenance.externalId === p.externalId || t.statementMatch?.externalId === p.externalId)) ||
        (t.provenance.source === 'import' && (t.provenance.rowDate ?? t.date) === p.date && (t.provenance.rowAmountCents ?? t.amountCents) === p.amountCents && normalizeDescription(t.provenance.rawDescription ?? '') === norm) ||
        (!!t.statementMatch && t.statementMatch.date === p.date && (t.statementMatch.amountCents ?? t.amountCents) === p.amountCents && normalizeDescription(t.statementMatch.rawDescription) === norm)),
  );
}

export function buildPreview(table: RawTable, s: ImportSettings, ctx: PreviewContext): ImportPreview {
  const { account } = ctx;
  const balanceDate = balanceAsOfDate(account, ctx.transactions);
  const flip = s.signConvention === 'invert' ? -1 : 1;
  const errors: ImportRowError[] = [];
  const parsed: Omit<ImportCandidate, 'kind' | 'looksLikeTransfer' | 'categoryId' | 'categorySource' | 'confidence' | 'reasons' | 'duplicate' | 'matchCandidates' | 'repeatInFile' | 'occurrenceMatch' | 'include'>[] = [];
  let skippedBlank = 0;
  const rows = dataRows(table, s.hasHeader);
  const truncated = rows.length > MAX_IMPORT_ROWS;

  for (const { line, cells } of rows.slice(0, MAX_IMPORT_ROWS)) {
    if (cells.every((c) => c === '')) {
      skippedBlank++;
      continue;
    }
    const raw = cells.join(' | ');
    const dateText = cell(cells, s.columns.date);
    const date = parseStatementDate(dateText, s.dateFormat);
    const amt = rawAmount(cells, s.columns, s.decimalSeparator);
    const desc = cell(cells, s.columns.description);
    if (!date) {
      errors.push({ rowNumber: line, raw, reason: dateText ? tr(`Date "${dateText}" doesn't match ${s.dateFormat}.`, `La fecha "${dateText}" no coincide con ${s.dateFormat}.`) : tr('Missing date.', 'Falta la fecha.') });
      continue;
    }
    if (amt === 'empty') {
      errors.push({ rowNumber: line, raw, reason: tr('Missing amount.', 'Falta el monto.') });
      continue;
    }
    if (amt === null) {
      errors.push({ rowNumber: line, raw, reason: tr('Amount could not be read.', 'No se pudo leer el monto.') });
      continue;
    }
    if (amt === 0) {
      errors.push({ rowNumber: line, raw, reason: tr('Amount is zero.', 'El monto es cero.') });
      continue;
    }
    const balText = s.columns.balance !== undefined ? cell(cells, s.columns.balance) : '';
    const bal = balText ? parseStatementAmount(balText, s.decimalSeparator) : null;
    parsed.push({
      rowNumber: line,
      date,
      amountCents: amt * flip,
      rawDescription: desc,
      merchant: desc ? cleanMerchant(desc) : '',
      balanceCents: bal === null ? null : bal * flip,
      externalId: cell(cells, s.columns.externalId) || null,
    });
  }

  const memory = buildMerchantMemory(ctx.transactions, merchantKey);
  const available = new Set(ctx.categories.filter((c) => !c.archived).map((c) => c.id));
  const acctTx = ctx.transactions.filter((t) => t.accountId === account.id);
  const sortedAbs = parsed.map((p) => Math.abs(p.amountCents)).sort((a, b) => a - b);
  const median = sortedAbs[Math.floor(sortedAbs.length / 2)] ?? 0;

  // Duplicate bookkeeping: exact matches consume an existing tx so two identical coffees stay two.
  const consumed = new Set<ID>();
  const fileKeyCount = new Map<string, number>();
  for (const p of parsed) {
    const k = `${p.date}|${p.amountCents}|${normalizeDescription(p.rawDescription)}`;
    fileKeyCount.set(k, (fileKeyCount.get(k) ?? 0) + 1);
  }

  const dates = parsed.map((p) => p.date).sort();
  const range = dates.length ? { from: dates[0]!, to: dates[dates.length - 1]! } : null;
  const occurrences: Occurrence[] = range
    ? expandOccurrences(ctx.recurring, ctx.exceptions, ctx.transactions, { from: addDays(range.from, -10), to: addDays(range.to, 10), today: ctx.today })
    : [];
  const usedOcc = new Set<string>();

  const candidates: ImportCandidate[] = parsed.map((p) => {
    const reasons: string[] = [];
    let confidence: Confidence = 'high';
    const inflow = p.amountCents > 0;
    let kind: CandidateKind = inflow ? 'income' : 'expense';
    let looksLikeTransfer = TRANSFER_RE.test(p.rawDescription);
    if (account.type === 'credit_card') {
      if (inflow && CARD_PAYMENT_RE.test(p.rawDescription)) looksLikeTransfer = true;
      else if (inflow) kind = 'refund';
    } else {
      if (inflow && REFUND_RE.test(p.rawDescription)) kind = 'refund';
      // Phase 4A.8 (N4): card-payment wording, or "payment" with a card's name or network ("PAYMENT TO VISA")
      if (!inflow && cardPaymentEvidence(p.rawDescription, ctx.accounts).looks) looksLikeTransfer = true;
    }
    const suggestedCard = !inflow && account.type !== 'credit_card' && looksLikeTransfer ? cardPaymentEvidence(p.rawDescription, ctx.accounts).cardId : null;
    const cat = suggestCategory(p.rawDescription, kind === 'income', memory, merchantKey(p.merchant), available);

    if (!p.rawDescription) {
      confidence = 'medium';
      reasons.push(tr('No description in the file.', 'El archivo no tiene descripción.'));
    }
    if (p.date > addDays(ctx.today, 31) || p.date < addDays(ctx.today, -366 * 5)) {
      confidence = 'low';
      reasons.push(tr('Date is far from today. Check the date format.', 'La fecha está lejos de hoy. Revisa el formato de fecha.'));
    }
    if (median > 0 && Math.abs(p.amountCents) >= 100000 && Math.abs(p.amountCents) >= median * 20) {
      if (confidence === 'high') confidence = 'medium';
      reasons.push(tr('Much larger than the other amounts in this file.', 'Mucho mayor que los demás montos de este archivo.'));
    }
    if (p.date < account.openingDate) reasons.push(tr('Before the account’s opening date: kept as history, does not change the balance.', 'Anterior a la fecha de apertura de la cuenta: se guarda como historial y no cambia el saldo.'));
    else if (p.date < balanceDate) reasons.push(tr(`Before this account’s confirmed balance (${formatShortDate(balanceDate)}): already included in it, kept as history, not added again.`, `Anterior al saldo confirmado de esta cuenta (${formatShortDate(balanceDate)}): ya está incluido en él, se guarda como historial y no se suma otra vez.`));
    if (looksLikeTransfer) reasons.push(tr('Looks like a transfer between your accounts. Choose the other account to import it as a transfer.', 'Parece una transferencia entre tus cuentas. Elige la otra cuenta para importarla como transferencia.'));

    // Duplicates
    let duplicate: ImportCandidate['duplicate'] = null;
    const norm = normalizeDescription(p.rawDescription);
    const exact = findExactDuplicate(p, acctTx, consumed);
    // Phase 4A.5.12: every existing transaction this row could be (pending items of any amount in the same direction,
    // posted transfer legs of the same amount), all listed, none chosen: the user picks one or says it's different.
    // Not "consumed" by an earlier row, so the file's order never decides which row is paired with which item.
    const matchCandidates = exact ? [] : findMatchCandidates(p, account, ctx.transactions, { accounts: ctx.accounts });
    const candidateIds = new Set(matchCandidates.map((m) => m.txId));
    if (exact?.statementMatch && !(p.externalId && exact.provenance.externalId === p.externalId)) {
      consumed.add(exact.id);
      duplicate = { level: 'exact', txId: exact.id, reason: tr(`Already matched to “${exact.merchant || 'a transaction'}” from a previous statement.`, `Ya coincide con “${exact.merchant || 'un movimiento'}” de un estado de cuenta anterior.`) };
    } else if (exact) {
      consumed.add(exact.id);
      duplicate = { level: 'exact', txId: exact.id, reason: p.externalId && exact.provenance.externalId === p.externalId ? tr('Same transaction ID was already imported.', 'Ya se importó el mismo ID de movimiento.') : tr('Already imported from a previous statement.', 'Ya se importó de un estado de cuenta anterior.') };
    } else {
      const likely = acctTx.find(
        (t) =>
          !consumed.has(t.id) &&
          !candidateIds.has(t.id) &&
          t.amountCents === p.amountCents &&
          Math.abs(diffDays(t.date, p.date)) <= 2 &&
          (t.kind === 'transfer' || similarity(t.merchant, p.rawDescription) >= 0.5 || similarity(t.provenance.rawDescription ?? t.merchant, p.rawDescription) >= 0.5 || (norm !== '' && normalizeDescription(t.merchant) !== '' && norm.includes(normalizeDescription(t.merchant)))),
      );
      if (likely) {
        consumed.add(likely.id);
        duplicate = { level: 'likely', txId: likely.id, reason: tr(`Possible duplicate of “${likely.merchant || 'a transaction'}” on ${likely.date}.`, `Posible duplicado de “${likely.merchant || 'un movimiento'}” del ${likely.date}.`) };
      }
    }
    if (matchCandidates.length) {
      reasons.push(tr(`Could be ${matchCandidates.length === 1 ? 'a transaction' : `one of ${matchCandidates.length} transactions`} already in Clarity. Choose which one it is, or that it's a different transaction.`, `Podría ser ${matchCandidates.length === 1 ? 'un movimiento' : `uno de ${matchCandidates.length} movimientos`} que ya está en Clarity. Elige cuál es, o indica que es un movimiento distinto.`));
    }

    const k = `${p.date}|${p.amountCents}|${norm}`;
    const repeatInFile = (fileKeyCount.get(k) ?? 0) > 1;

    // Phase 4A.9: the row's likely kind narrows which scheduled items it could pay; amount and date alone are only a
    // suggestion (not selected); evidence (the item's name in the description, or the same payee linked to it before)
    // and no equally good alternative make it strong (selected by default).
    const rowKind = looksLikeTransfer ? 'transfer' as const : kind;
    const sugg = suggestOccurrenceLink({ accountId: account.id, date: p.date, amountCents: p.amountCents, merchant: p.merchant || p.rawDescription, kind: rowKind, toAccountId: suggestedCard }, occurrences.filter((o) => !usedOcc.has(o.key)), ctx.transactions);
    const occ = sugg?.occurrence ?? null;
    if (occ && sugg!.strong) usedOcc.add(occ.key);

    // Phase 4A.5.12: a row with possible matches is never selected until the user decides
    const include = !duplicate && !matchCandidates.length && confidence !== 'low' && !looksLikeTransfer;
    if (looksLikeTransfer && !duplicate && !matchCandidates.length) reasons.push(tr('Not selected until you confirm the other account.', 'No se selecciona hasta que confirmes la otra cuenta.'));
    return {
      ...p,
      kind,
      looksLikeTransfer,
      categoryId: kind === 'refund' ? suggestCategory(p.rawDescription, false, memory, merchantKey(p.merchant), available).categoryId : cat.categoryId,
      categorySource: cat.source,
      confidence,
      reasons,
      duplicate,
      matchCandidates,
      repeatInFile,
      occurrenceMatch: occ ? { key: occ.key, recurringId: occ.recurringId, originalDate: occ.originalDate, name: occ.name, date: occ.date, strong: sugg!.strong, evidence: sugg!.evidence, ambiguous: sugg!.ambiguous } : null,
      include,
      ...(suggestedCard && suggestedCard !== account.id ? { suggestedOtherAccountId: suggestedCard } : {}),
    };
  });

  // Phase 4A.8 (N1): a returned card payment whose payment is in this same statement: proposed, never decided
  const pairs = statementReturnOptions(candidates, account, ctx.accounts);
  for (const c of candidates) {
    const opts = pairs.get(c.rowNumber);
    if (!opts) continue;
    c.statementReturnOf = opts;
    c.include = false;
    c.reasons.push(tr(`Could be the return of the card payment in ${opts.length === 1 ? `row ${opts[0]!.paymentRow}` : `rows ${opts.map((o) => o.paymentRow).join(', ')}`} of this statement. Choose whether it is, or that it's a separate transaction.`, `Podría ser la devolución del pago de tarjeta de ${opts.length === 1 ? `la fila ${opts[0]!.paymentRow}` : `las filas ${opts.map((o) => o.paymentRow).join(', ')}`} de este estado de cuenta. Elige si lo es, o indica que es un movimiento aparte.`));
  }

  const already = ctx.importBatches.find((b) => b.fileHash === ctx.fileHash && b.accountId === account.id && !b.undoneAt) ?? null;
  return {
    candidates,
    errors,
    skippedBlank,
    fileAlreadyImported: already,
    dateRange: range,
    runningBalanceConsistent: runningBalanceCheck(parsed.map((p) => ({ amount: p.amountCents, balance: p.balanceCents, date: p.date }))),
    truncated,
  };
}

/**
 * Compare the statement's closing balance with what the app's balance would be after importing
 * the included rows. Never applies an adjustment itself.
 * `postedByMatch` (Phase 4A.5.10): transactions the user confirmed a statement row matches; they are treated as
 * posted (the rows themselves are not added). Phase 4A.5.14: per leg; see below.
 */
export function reconcilePreview(preview: ImportPreview, included: readonly ImportCandidate[], ctx: Pick<PreviewContext, 'account' | 'transactions'> & { postedByMatch?: readonly (ID | { txId: ID; effectCents: Cents })[] }): ReconciliationPreview | null {
  if (ctx.postedByMatch?.length) {
    // Phase 4A.5.14: only the linked leg (and a fee recorded on that same leg) counts as posted, never the other side
    // of a transfer. `effectCents`: what the linked leg will take from / add to this account once a confirmed transfer
    // fee is recorded (the statement amount).
    const links = ctx.postedByMatch.map((x) => (typeof x === 'string' ? { txId: x, effectCents: null } : x));
    const byId = new Map(links.map((l) => [l.txId, l.effectCents]));
    const legs = ctx.transactions.filter((t) => byId.has(t.id));
    const feeIds = new Set(legs.flatMap((l) => { const f = feeOfLeg(l, ctx.transactions); return f ? [f.id] : []; }));
    const overridden = new Set(legs.filter((l) => byId.get(l.id) !== null && byId.get(l.id) !== undefined).map((l) => l.transferGroupId).filter(Boolean));
    ctx = {
      ...ctx,
      transactions: ctx.transactions.flatMap((t) => {
        if (byId.has(t.id)) { const e = byId.get(t.id); return [{ ...t, status: 'confirmed' as const, postedDate: undefined, ...(e !== null && e !== undefined ? { amountCents: e } : {}) }]; }
        if (feeIds.has(t.id)) return overridden.has(t.transferFeeOf) ? [] : [{ ...t, status: 'confirmed' as const, postedDate: undefined }];
        return [t];
      }),
    };
  }
  const withBal = preview.candidates.filter((c) => c.balanceCents !== null);
  if (withBal.length === 0) return null;
  const ascending = withBal[0]!.date <= withBal[withBal.length - 1]!.date;
  const closing = ascending ? withBal[withBal.length - 1]! : withBal[0]!;
  const date = closing.date;
  if (date < ctx.account.openingDate) {
    return {
      statementBalanceCents: closing.balanceCents!,
      statementDate: date,
      appBalanceCents: ctx.account.openingBalanceCents,
      differenceCents: 0,
      runningBalanceConsistent: preview.runningBalanceConsistent,
      note: tr('The statement ends before this account’s opening date, so it does not change the current balance.', 'El estado de cuenta termina antes de la fecha de apertura de esta cuenta, así que no cambia el saldo actual.'),
    };
  }
  // Phase 4A.5.9: a statement that ends before the account's confirmed balance (Update balance) can't correct it:
  // that later confirmation already includes everything on the statement.
  const confirmedDate = balanceAsOfDate(ctx.account, ctx.transactions);
  if (date < confirmedDate) {
    return {
      statementBalanceCents: closing.balanceCents!,
      statementDate: date,
      appBalanceCents: postedBalance(ctx.account, ctx.transactions, date),
      differenceCents: 0,
      runningBalanceConsistent: preview.runningBalanceConsistent,
      note: tr(`The statement ends on ${formatShortDate(date)}, before this account’s confirmed balance (${formatShortDate(confirmedDate)}), so its ending balance isn’t used to adjust it.`, `El estado de cuenta termina el ${formatShortDate(date)}, antes del saldo confirmado de esta cuenta (${formatShortDate(confirmedDate)}), así que su saldo final no se usa para ajustarlo.`),
    };
  }
  const simulated: Transaction[] = [
    ...ctx.transactions,
    ...included.map((c, i) => ({
      id: `sim${i}`, accountId: ctx.account.id, date: c.date, amountCents: c.amountCents, kind: 'expense', status: 'confirmed', merchant: '',
      categoryId: null, notes: '', provenance: { source: 'import' }, createdAt: 0, updatedAt: 0,
      // Phase 4A.5.8: rows dated before the confirmed balance date are history only when imported (same rule as commitImport)
      ...(c.date < balanceAsOfDate(ctx.account, ctx.transactions) ? { includedInBalance: true } : {}),
    }) as Transaction),
  ];
  // Phase 4A.5.9: a statement shows POSTED transactions, so it is compared with Clarity's posted balance (pending items
  // left out), the same convention as onboarding, a new account and Update balance.
  const app = postedBalance(ctx.account, simulated, date);
  const differenceCents = closing.balanceCents! - app;
  const slim = (t: Transaction) => ({ id: t.id, date: t.date, merchant: t.merchant, kind: t.kind, amountCents: t.amountCents });
  const exactSets = pendingMatches(ctx.account, ctx.transactions, date, differenceCents);
  return {
    statementBalanceCents: closing.balanceCents!,
    statementDate: date,
    appBalanceCents: app,
    differenceCents,
    runningBalanceConsistent: preview.runningBalanceConsistent,
    pendingMatches: exactSets.map((set) => set.map(slim)),
    pendingPartial: pendingPartialMatches(ctx.account, ctx.transactions, date, differenceCents, exactSets).map(slim),
  };
}
