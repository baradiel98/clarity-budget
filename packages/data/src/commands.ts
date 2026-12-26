import { LOOK_IDS } from './look';
import {
  addDays, defaultCategories, diffDays, formatCents, formatShortDate, localISODate, MATCH_AMOUNT_NOTE, MATCH_PARTIAL_RETURN_LABEL, MATCH_PARTIAL_RETURN_NOTE, RETURN_ROW_TEXT, MATCH_RETURN_LABEL, MATCH_RETURN_NOTE, MATCH_FEE_LABEL, MATCH_FEE_NOTE, MATCH_NOT_FEE, MATCH_PENDING_NOTE, MATCH_POSTED_NOTE, MATCH_TRANSFER_NOTE, STATEMENT_RETURN_ROW_TEXT, FEE_BLOCKED_BY_RETURNS, type Account, type AccountType, type Cents, type Category, type ID, type ISODate, type ImportBatch,
  type MappingProfile, type OccurrenceException, type Provenance, type RecurringAmount, type RecurringItem, type RecurringKind, type Schedule, type Settings,
  type Split, type Transaction, type TxKind, type TxStatus, type WeekendRule, type WorkspaceData, tr, getLocale, localizedCategory } from '@clarity/shared';
import { accountBalance, applyWeekendRule, balanceAsOfDate, expandOccurrences, inclusionProblem, occurrenceEligible, occurrenceEvidence, occurrenceLinkProblem, paymentReturnStatus, suggestOccurrenceLink, type OccurrenceSuggestion, pendingMatches, pendingPartialMatches, postedBalance, validateTransaction, validateTransferPair, type InclusionProblem, type Occurrence, type ValidationIssue } from '@clarity/engine';
import { candidateLabel, feeOfLeg, findExactDuplicate, findMatchCandidates, findReturnCandidates, returnedBlocksFee, sameSnapshot, snapshotOf, statementReturnOptions, type CandidateSnapshot, type ImportCandidate, type ImportSettings, type MatchCandidate, type ReconciliationPreview, type StatementReturnOption } from '@clarity/import';
import { applyOps as applyLocal, type Op } from './ops';
import { checkOwner } from './household';
import { afterEditReviewed } from './toReview';
import { DATE_PASSED, scheduleProblem } from './paydays';

/**
 * Pure commands: given the current data, return the ops to persist. Every command validates
 * against the engine's rules and throws CommandError with user-facing messages.
 */
export interface Ctx {
  data: WorkspaceData;
  now: number;
  today: ISODate;
  newId: (prefix: string) => string;
}

export class CommandError extends Error {
  constructor(public issues: ValidationIssue[]) {
    super(issues.map((i) => i.message).join(' '));
    this.name = 'CommandError';
  }
}

const fail = (message: string, field = 'form'): never => {
  throw new CommandError([{ field, message }]);
};

function assertValid(tx: Transaction, ctx: Ctx) {
  const issues = validateTransaction(tx, ctx.data.accounts, ctx.data.categories);
  if (issues.length) throw new CommandError(issues);
}

// ───────────────────────── settings & workspace ─────────────────────────

export function defaultSettings(now: number, baseCurrency = 'USD'): Settings {
  return {
    id: 'settings', baseCurrency, minReserveCents: 0, defaultAccountId: null, autoLockMinutes: 15, theme: 'system', lastBackupAt: null,
    txSinceBackup: 0, backupReminderDays: 14, backupReminderTxCount: 50, onboardingComplete: false, createdAt: now, updatedAt: now,
  };
}

export function updateSettings(ctx: Ctx, patch: Partial<Omit<Settings, 'id' | 'createdAt'>>): Op[] {
  if (patch.minReserveCents !== undefined && (!Number.isSafeInteger(patch.minReserveCents) || patch.minReserveCents < 0)) fail(tr('Reserve must be zero or more.', 'La reserva debe ser cero o más.'), 'minReserveCents');
  if (patch.autoLockMinutes !== undefined && (patch.autoLockMinutes < 1 || patch.autoLockMinutes > 240)) fail(tr('Auto-lock must be between 1 and 240 minutes.', 'El bloqueo automático debe estar entre 1 y 240 minutos.'), 'autoLockMinutes');
  if (patch.theme !== undefined && !['system', 'light', 'dark'].includes(patch.theme)) fail(tr('Choose System, Light or Dark.', 'Elige Sistema, Claro u Oscuro.'), 'theme');
  if (patch.darkStyle !== undefined && !['dim', 'oled'].includes(patch.darkStyle)) fail(tr('Choose Dim or OLED.', 'Elige Atenuado u OLED.'), 'darkStyle');
  if (patch.barStyle !== undefined && !['liquid', 'clear', 'classic'].includes(patch.barStyle)) fail(tr('Choose Liquid, Clear or Classic.', 'Elige Líquido, Transparente o Clásico.'), 'barStyle');
  if (patch.look !== undefined && !LOOK_IDS.includes(patch.look)) fail(tr('Choose one of the six colors.', 'Elige uno de los seis colores.'), 'look');
  return [{ t: 'put', table: 'settings', value: { ...ctx.data.settings, ...patch, updatedAt: ctx.now } }];
}

export function seedCategories(ctx: Ctx): Op[] {
  return defaultCategories(ctx.now).map((c) => ({ t: 'put', table: 'categories', value: c }));
}

// ───────────────────────── accounts ─────────────────────────

export interface AccountInput {
  name: string;
  type: AccountType;
  /**
   * Balance today as the user sees it, signed: a negative checking/savings/cash balance is overdrawn.
   * For cards it is the AMOUNT OWED: positive = owed, negative = the card is in credit (Phase 4A.5.8; never abs()).
   */
  currentBalanceCents: Cents;
  spendable?: boolean;
  /** Phase 19b: a household member's id; absent or null = shared. */
  ownerId?: ID | null;
}

export function createAccount(ctx: Ctx, input: AccountInput): { ops: Op[]; account: Account } {
  const name = input.name.trim();
  if (!name) fail(tr('Give the account a name.', 'Ponle un nombre a la cuenta.'), 'name');
  if (!Number.isSafeInteger(input.currentBalanceCents)) fail(tr('Enter a valid balance.', 'Ingresa un saldo válido.'), 'balance');
  const isCard = input.type === 'credit_card';
  const owner = checkOwner(ctx.data, input.ownerId);
  const account: Account = {
    id: ctx.newId('acct'),
    name,
    type: input.type,
    currency: ctx.data.settings.baseCurrency,
    openingBalanceCents: isCard ? 0 - input.currentBalanceCents : input.currentBalanceCents, // 0 - x: never −0
    openingDate: ctx.today,
    spendable: isCard ? false : (input.spendable ?? input.type !== 'savings'),
    archived: false,
    ...(owner ? { ownerId: owner } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  const ops: Op[] = [{ t: 'put', table: 'accounts', value: account }];
  if (!ctx.data.settings.defaultAccountId && account.spendable) ops.push(...updateSettings(ctx, { defaultAccountId: account.id }));
  return { ops, account };
}

export function updateAccount(ctx: Ctx, id: ID, patch: Partial<Pick<Account, 'name' | 'spendable' | 'archived'>> & { /** Phase 19b: null = shared. */ ownerId?: ID | null }): Op[] {
  const a = ctx.data.accounts.find((x) => x.id === id) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  if (patch.name !== undefined && !patch.name.trim()) fail(tr('Give the account a name.', 'Ponle un nombre a la cuenta.'), 'name');
  const { ownerId, ...rest } = patch;
  const next: Account = { ...a, ...rest, ...(patch.name ? { name: patch.name.trim() } : {}), updatedAt: ctx.now };
  if (ownerId !== undefined) {
    const owner = checkOwner(ctx.data, ownerId);
    if (owner) next.ownerId = owner;
    else delete next.ownerId;
  }
  if (next.type === 'credit_card') next.spendable = false;
  const ops: Op[] = [{ t: 'put', table: 'accounts', value: next }];
  if (patch.archived && ctx.data.settings.defaultAccountId === id) ops.push(...updateSettings(ctx, { defaultAccountId: null }));
  return ops;
}

// ───────────────────────── archiving (Phase 4A.4.2) ─────────────────────────

/** What still uses an account: active scheduled items (paid from it or into it) and planned future transactions. */
export interface AccountUsage {
  recurring: { item: RecurringItem; role: 'from' | 'to' }[];
  planned: Transaction[];
}

/** The account's balance today and, when it owes money, what archiving does to that debt (Phase 4A.4.4). */
export function archiveBalanceReview(data: WorkspaceData, accountId: ID, today: ISODate): { balanceCents: Cents; note: string | null } {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account) return { balanceCents: 0, note: null };
  const balanceCents = accountBalance(account, data.transactions, today);
  return { balanceCents, note: archiveBalanceNote(account, balanceCents, data.settings.baseCurrency) };
}

/** Shown wherever pausing is offered with archiving (Phase 4A.4.4): the existing pause/resume rule. */
export const PAUSE_NOTE = (): string =>
  tr('Pausing skips every payment due while it is paused. When you resume it, payments that fell due during the pause are not brought back and won\'t show as overdue.', 'Pausar omite cada pago que vence mientras está en pausa. Cuando lo reanudas, los pagos que vencieron durante la pausa no se recuperan ni aparecen como vencidos.');

/** Plain-language note about an account's debt before it is archived (Phase 4A.4.4). */
export function archiveBalanceNote(account: Account, balanceCents: Cents, baseCurrency: string): string | null {
  const f = (c: Cents) => formatCents(c, account.currency);
  const name = account.name;
  if (account.type === 'credit_card') {
    return balanceCents < 0
      ? tr(`${name} still owes ${f(-balanceCents)}. Archiving doesn't clear it: the card stays in your totals, and the "no payment scheduled" warning stays until it's paid or a payment is scheduled.`, `${name} todavía debe ${f(-balanceCents)}. Archivarla no lo borra: la tarjeta sigue en tus totales, y el aviso de "sin pago programado" sigue hasta que se pague o se programe un pago.`)
      : null;
  }
  if (balanceCents >= 0) return null;
  if (account.currency !== baseCurrency) {
    return tr(`${name} is at ${f(balanceCents)}. It's in ${account.currency}, so it isn't counted in Safe to Spend (${baseCurrency}), before or after archiving.`, `${name} tiene ${f(balanceCents)}. Está en ${account.currency}, así que no se cuenta en Disponible para gastar (${baseCurrency}), ni antes ni después de archivarla.`);
  }
  // Phase 4A.5.9 (owner decision): a negative balance counts against Safe to Spend whether or not the account is
  // spendable (savings included), before and after archiving.
  return tr(`${name} is overdrawn by ${f(-balanceCents)}. Archiving doesn't clear it: Safe to Spend keeps counting ${f(-balanceCents)} against your spendable accounts until ${name} is back to ${f(0)}.`, `${name} está sobregirada por ${f(-balanceCents)}. Archivarla no lo resuelve: Disponible para gastar sigue contando ${f(-balanceCents)} contra tus cuentas disponibles hasta que ${name} vuelva a ${f(0)}.`);
}

export function accountUsage(data: WorkspaceData, accountId: ID, today: ISODate): AccountUsage {
  const recurring: AccountUsage['recurring'] = [];
  for (const r of data.recurring) {
    if (r.paused || (r.endDate && r.endDate < today)) continue;
    // a one-time item already in the past and recorded is done
    if (r.schedule.freq === 'once' && r.schedule.date < today && data.transactions.some((t) => t.occurrenceRef?.recurringId === r.id)) continue;
    if (r.accountId === accountId) recurring.push({ item: r, role: 'from' });
    else if (r.toAccountId === accountId) recurring.push({ item: r, role: 'to' });
  }
  const planned = data.transactions.filter((t) => t.accountId === accountId && t.date > today);
  return { recurring, planned };
}

/** One line describing how a scheduled item uses the account (shared by web and mobile). */
export function describeUsage(use: AccountUsage['recurring'][number], accounts: readonly Account[]): string {
  const name = (id?: ID) => accounts.find((a) => a.id === id)?.name ?? tr('another account', 'otra cuenta');
  const r = use.item;
  if (r.kind === 'income') return tr(`${r.name}: income paid into ${name(r.accountId)}`, `${r.name}: ingreso depositado en ${name(r.accountId)}`);
  if (r.toAccountId) return tr(`${r.name}: ${r.amount.type === 'card_full_balance' ? 'card payment' : 'transfer'} from ${name(r.accountId)} to ${name(r.toAccountId)}`, `${r.name}: ${r.amount.type === 'card_full_balance' ? 'pago de tarjeta' : 'transferencia'} de ${name(r.accountId)} a ${name(r.toAccountId)}`);
  return tr(`${r.name}: ${r.kind === 'subscription' ? 'subscription' : 'bill'} paid from ${name(r.accountId)}`, `${r.name}: ${r.kind === 'subscription' ? 'suscripción' : 'factura'} pagada desde ${name(r.accountId)}`);
}

/** Active accounts a scheduled item can be moved to instead of the account being archived. */
export function archiveTargets(use: AccountUsage['recurring'][number], accounts: readonly Account[], archivingId: ID): Account[] {
  const r = use.item;
  return accounts.filter((a) =>
    !a.archived && a.id !== archivingId && a.id !== r.accountId && a.id !== r.toAccountId &&
    (use.role !== 'to' || r.amount.type !== 'card_full_balance' || a.type === 'credit_card'));
}

/** The user's explicit choice for each scheduled item before archiving. Items not mentioned stay as they are. */
export interface ArchivePlan {
  /** recurring item id → active account to use instead (on the side that uses the archived account). */
  reassign?: Record<ID, ID>;
  /** recurring item ids to pause (paused items are not counted until resumed). */
  pause?: ID[];
}

/**
 * Archive an account, applying only the changes the user chose for its scheduled items (Phase 4A.4.2).
 * Nothing is reassigned, paused or deleted unless it is in the plan; items left alone stay counted
 * (paid from what the archived account holds; the rest is counted against the spendable accounts).
 */
export function archiveAccount(ctx: Ctx, id: ID, plan: ArchivePlan = {}): Op[] {
  const account = ctx.data.accounts.find((a) => a.id === id) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  if (account.archived) fail(tr('This account is already archived.', 'Esta cuenta ya está archivada.'));
  const usage = accountUsage(ctx.data, id, ctx.today);
  let data = ctx.data;
  const ops: Op[] = [];
  const step = (r: Op[]) => {
    ops.push(...r);
    data = applyLocal(data, r);
  };
  const c = (): Ctx => ({ ...ctx, data });
  for (const [recId, targetId] of Object.entries(plan.reassign ?? {})) {
    const use = usage.recurring.find((u) => u.item.id === recId) ?? fail(tr('That scheduled item no longer uses this account.', 'Ese elemento programado ya no usa esta cuenta.'));
    if (plan.pause?.includes(recId)) fail(tr('Choose either a new account or pause, not both.', 'Elige una cuenta nueva o pausar, no ambas.'));
    const target = data.accounts.find((a) => a.id === targetId);
    if (!target || target.archived || target.id === id) fail(tr(`Choose an active account for ${use.item.name}.`, `Elige una cuenta activa para ${use.item.name}.`), 'accountId');
    const r = use.item;
    step(updateRecurring(c(), r.id, {
      name: r.name, kind: r.kind, categoryId: r.categoryId, schedule: r.schedule, amount: r.amount, weekendRule: r.weekendRule,
      startDate: r.startDate, ...(r.endDate ? { endDate: r.endDate } : {}),
      accountId: use.role === 'from' ? targetId : r.accountId,
      ...(use.role === 'to' ? { toAccountId: targetId } : r.toAccountId ? { toAccountId: r.toAccountId } : {}),
    }));
  }
  for (const recId of plan.pause ?? []) {
    if (!usage.recurring.some((u) => u.item.id === recId)) fail(tr('That scheduled item no longer uses this account.', 'Ese elemento programado ya no usa esta cuenta.'));
    step(setRecurringPaused(c(), recId, true));
  }
  step(updateAccount(c(), id, { archived: true }));
  return ops;
}

/**
 * "Update balance": records an explicit adjustment transaction for the difference between
 * the app's balance and the real balance, with a reason. Never edits history.
 */
/** Phase 4A.5.8: what "Update balance" would do, without doing it. `bankCents` is entered the same way as adjustBalance's. */
export interface BalanceUpdatePreview {
  /** Clarity's posted balance in the account's sign convention (card owed = negative). */
  postedCents: Cents;
  /** The bank's figure in the same convention. */
  bankCents: Cents;
  differenceCents: Cents;
  /** Sets of pending items whose amounts add up exactly to the difference (possibly cleared at the bank). */
  matches: Transaction[][];
  /** Phase 4A.5.9: pending items in the same direction that could explain part of the difference. */
  partial: Transaction[];
}

export function previewBalanceUpdate(data: WorkspaceData, accountId: ID, enteredCents: Cents, date: ISODate): BalanceUpdatePreview {
  const a = data.accounts.find((x) => x.id === accountId) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  // Cards are entered as the amount owed (positive = owed, negative = in credit); stored as the negative of that.
  const bankCents = a.type === 'credit_card' ? 0 - enteredCents : enteredCents;
  const postedCents = postedBalance(a, data.transactions, date);
  const differenceCents = bankCents - postedCents;
  const matches = pendingMatches(a, data.transactions, date, differenceCents);
  return { postedCents, bankCents, differenceCents, matches, partial: pendingPartialMatches(a, data.transactions, date, differenceCents, matches) };
}

/**
 * "Update balance". The figure entered is the bank's POSTED balance (Phase 4A.5.6), signed (Phase 4A.5.8: overdrawn
 * accounts are negative; a card's figure is the amount owed, negative when the card is in credit).
 * - Exact match: no transaction is created; the account's confirmed balance date moves to `date` (Phase 4A.5.8, D8).
 * - A difference that adds up exactly to pending items is refused unless `unrelatedToPending` is set: one of them may
 *   have cleared at the bank, and recording it as an adjustment would count it twice once it is marked posted (D2).
 *   Nothing is marked posted automatically.
 */
export function adjustBalance(
  ctx: Ctx,
  accountId: ID,
  actualBalanceCents: Cents,
  reason: string,
  date: ISODate = ctx.today,
  opts: { unrelatedToPending?: boolean } = {},
): { ops: Op[]; tx: Transaction | null; reconciled: boolean } {
  const a = ctx.data.accounts.find((x) => x.id === accountId) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  if (!Number.isSafeInteger(actualBalanceCents)) fail(tr('Enter a valid balance.', 'Ingresa un saldo válido.'), 'balance');
  const p = previewBalanceUpdate(ctx.data, accountId, actualBalanceCents, date);
  const latest = !(a.balanceConfirmedDate && a.balanceConfirmedDate > date);
  // Phase 5A: remember the figure entered (the bank's posted balance, signed like the account) for the daily ledger
  const confirmed: Account = { ...a, balanceConfirmedDate: latest ? date : a.balanceConfirmedDate!, ...(latest ? { balanceConfirmation: { date, postedCents: p.bankCents, at: ctx.now } } : {}), updatedAt: ctx.now };
  const confirmOp: Op = { t: 'put', table: 'accounts', value: confirmed };
  if (p.differenceCents === 0) return { ops: [confirmOp], tx: null, reconciled: true };
  const describe = (t: Transaction) => tr(`${t.merchant || t.kind} ${formatCents(t.amountCents, a.currency, { sign: 'always' })} on ${formatShortDate(t.date)}`, `${t.merchant || t.kind} ${formatCents(t.amountCents, a.currency, { sign: 'always' })} el ${formatShortDate(t.date)}`);
  if (p.matches.length && !opts.unrelatedToPending) {
    const items = [...new Map(p.matches.flat().map((t) => [t.id, t])).values()];
    throw new CommandError([{ field: 'pending_match', message: tr(`The difference (${formatCents(p.differenceCents, a.currency, { sign: 'always' })}) matches pending ${items.length === 1 ? 'item' : 'items'}: ${items.map(describe).join('; ')}. If it has cleared at your bank, mark it posted first; otherwise confirm the difference isn't related.`, `La diferencia (${formatCents(p.differenceCents, a.currency, { sign: 'always' })}) coincide con ${items.length === 1 ? 'un elemento pendiente' : 'elementos pendientes'}: ${items.map(describe).join('; ')}. Si ya se procesó en tu banco, márcalo como procesado primero; si no, confirma que la diferencia no está relacionada.`) }]);
  }
  // Phase 4A.5.9: a pending item in the same direction could explain part of the difference
  if (p.partial.length && !opts.unrelatedToPending) {
    throw new CommandError([{ field: 'pending_match', message: tr(`Part of the difference (${formatCents(p.differenceCents, a.currency, { sign: 'always' })}) could be pending ${p.partial.length === 1 ? 'item' : 'items'} that cleared: ${p.partial.map(describe).join('; ')}. If one has cleared, mark it posted first; otherwise confirm the difference isn't related.`, `Parte de la diferencia (${formatCents(p.differenceCents, a.currency, { sign: 'always' })}) podría ser ${p.partial.length === 1 ? 'un elemento pendiente que ya se procesó' : 'elementos pendientes que ya se procesaron'}: ${p.partial.map(describe).join('; ')}. Si alguno ya se procesó, márcalo como procesado primero; si no, confirma que la diferencia no está relacionada.`) }]);
  }
  const unrelated = [...new Map([...p.matches.flat(), ...p.partial].map((t) => [t.id, t])).values()];
  const tx: Transaction = {
    id: ctx.newId('tx'), accountId, date, amountCents: p.differenceCents, kind: 'adjustment', status: 'confirmed', merchant: tr('Balance adjustment', 'Ajuste de saldo'),
    categoryId: null, notes: unrelated.length ? tr(`Confirmed not related to pending ${unrelated.length === 1 ? 'item' : 'items'} (kept pending): ${unrelated.map(describe).join('; ')}`, `Confirmado sin relación con ${unrelated.length === 1 ? 'el elemento pendiente' : 'los elementos pendientes'} (siguen pendientes): ${unrelated.map(describe).join('; ')}`) : '',
    adjustmentReason: reason.trim() || tr('Balance updated to match bank', 'Saldo actualizado para coincidir con el banco'), provenance: { source: 'manual' },
    createdAt: ctx.now, updatedAt: ctx.now,
  };
  assertValid(tx, ctx);
  return { ops: [{ t: 'put', table: 'transactions', value: tx }, confirmOp, ...bumpBackupCounter(ctx, 1)], tx, reconciled: true };
}

/**
 * Phase 4A.5.8: mark a pending transaction posted. Phase 4A.5.14: ONE leg only: a transfer's other leg settles on its
 * own (the receiving bank may not have posted it yet). A transfer fee recorded on this leg's account posts with it
 * (the bank shows them as one row). Ids, amounts and history are unchanged.
 */
export function markTransactionPosted(ctx: Ctx, id: ID): Op[] {
  const t = ctx.data.transactions.find((x) => x.id === id) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.'));
  if (t.status !== 'pending') return [];
  const fee = feeOfLeg(t, ctx.data.transactions);
  return [t, ...(fee && fee.status === 'pending' ? [fee] : [])].map((l): Op => { const pd = postedDateOnManualPosting(ctx, l.accountId, l.date); return { t: 'put', table: 'transactions', value: { ...l, status: 'confirmed', ...(pd ? { postedDate: pd } : {}), updatedAt: ctx.now } }; });
}

const INCLUSION_MESSAGE: Record<InclusionProblem, (name: string, bd: ISODate) => string> = {
  pending: (n) => tr(`A pending transaction can't already be in ${n}'s posted balance. Mark it posted first, or untick “Already included”.`, `Un movimiento pendiente no puede estar ya en el saldo procesado de ${n}. Márcalo como procesado primero o desmarca “Ya incluido”.`),
  future: (n) => tr(`A future-dated transaction can't already be in ${n}'s balance.`, `Un movimiento con fecha futura no puede estar ya en el saldo de ${n}.`),
  before_opening: (n) => tr(`This is dated before ${n} was added, so it's already history only. Untick “Already included”.`, `Tiene fecha anterior a cuando se agregó ${n}, así que ya es solo historial. Desmarca “Ya incluido”.`),
  after_balance_date: (n, bd) => tr(`This is dated after ${n}'s confirmed balance (${formatShortDate(bd)}), so it can't already be included in it.`, `Tiene fecha posterior al saldo confirmado de ${n} (${formatShortDate(bd)}), así que no puede estar incluido en él.`),
};

/**
 * Phase 4A.5.8: "already included" for one account effect (a transaction, or one leg of a transfer), decided against
 * THAT account's confirmed balance date. `requested` true/false is the user's explicit choice (validated, never
 * overridden; allowed from the opening date through the confirmed date). Undefined: on a new transaction, a posted one
 * dated from the opening date to the day BEFORE the confirmed date is history only by default (D6); on an edit, the
 * transaction keeps its current state.
 */
function inclusionFor(ctx: Ctx, accountId: ID, date: ISODate, status: TxStatus, requested: boolean | undefined, prev: Transaction | undefined): Pick<Transaction, 'includedInBalance' | 'includedAsOf'> {
  const acct = ctx.data.accounts.find((a) => a.id === accountId);
  if (!acct) return {};
  const others = prev ? ctx.data.transactions.filter((t) => t.id !== prev.id) : ctx.data.transactions;
  const problem = inclusionProblem(acct, others, date, status, ctx.today);
  const bd = balanceAsOfDate(acct, others);
  // Default (owner decision, Phase 4A.5.8): history only when dated STRICTLY BEFORE the confirmed date; an item dated on
  // that date counts unless the user ticks it (a same-day purchase after reconciling usually isn't in the bank's figure).
  const want = requested ?? (prev ? !!prev.includedInBalance : problem === null && date < bd);
  if (!want) return {};
  if (problem) fail(INCLUSION_MESSAGE[problem](acct.name, bd), 'includedInBalance');
  const asOf = prev?.includedInBalance && prev.includedAsOf && prev.includedAsOf >= date ? prev.includedAsOf : bd;
  return { includedInBalance: true, includedAsOf: asOf };
}

// ───────────────────────── transactions ─────────────────────────

export interface TxInput {
  kind: Exclude<TxKind, 'adjustment'>;
  accountId: ID;
  /** Required for transfers (destination). */
  toAccountId?: ID;
  date: ISODate;
  /** Positive magnitude typed by the user. Direction comes from `kind`. */
  amountCents: Cents;
  merchant: string;
  categoryId: ID | null;
  notes?: string;
  status?: TxStatus;
  /** Positive magnitudes per category; must add up to amountCents. */
  splits?: { categoryId: ID; amountCents: Cents }[];
  refundOfId?: ID;
  occurrenceRef?: { recurringId: ID; originalDate: ISODate };
  /** Where this came from (defaults to manual). Capture keeps the user's words in `rawDescription`. */
  provenance?: Provenance;
  /**
   * Already included in the account's confirmed balance; kept as history only (Phase 4A.5.6). For a transfer this is the
   * SENDING account's effect. true/false = the user's explicit choice; omitted = the default rule (Phase 4A.5.8, D6).
   */
  includedInBalance?: boolean;
  /** Phase 4A.5.8: the same for the RECEIVING account of a transfer, decided against that account's own balance date. */
  toIncludedInBalance?: boolean;
  /**
   * Phase 4A.5.14: for a transfer, the RECEIVING leg's status (each leg settles on its own: "Sent · awaiting deposit"
   * is a posted sending leg with a pending receiving leg). `status` is the sending leg's. Omitted: on a new transfer,
   * the same as `status`; on an edit, the receiving leg keeps its own status unless `status` changed.
   */
  toStatus?: TxStatus;
}

function bumpBackupCounter(ctx: Ctx, n: number): Op[] {
  return [{ t: 'put', table: 'settings', value: { ...ctx.data.settings, txSinceBackup: ctx.data.settings.txSinceBackup + n, updatedAt: ctx.now } }];
}

function signFor(kind: TxInput['kind']): 1 | -1 {
  return kind === 'expense' ? -1 : 1;
}

/**
 * Phase 4A.5.14: one leg's (or transaction's) status and posting date on save. A transaction linked to a statement row
 * can't be made pending here: the statement shows it posted (undo that import instead). An unchanged status keeps
 * its posting date. A posting date is only ever recorded from a statement row (the bank's own date); marked posted
 * by hand, the day it really posted isn't known, so the transaction counts as posted from its own date.
 */
function settled(ctx: Ctx, prev: Transaction | undefined, status: TxStatus, accountId: ID, date: ISODate): Pick<Transaction, 'status' | 'postedDate'> {
  if (prev?.statementMatch && status !== prev.status) {
    fail(tr(`“${prev.merchant || prev.kind}” is linked to a statement row (${formatShortDate(prev.statementMatch.date)}), which shows it posted. To make it pending again, undo that import.`, `“${prev.merchant || prev.kind}” está vinculado a una fila de un estado de cuenta (${formatShortDate(prev.statementMatch.date)}), que lo muestra procesado. Para volver a dejarlo pendiente, deshaz esa importación.`), 'status');
  }
  if (status === 'pending') return { status };
  if (prev && prev.status === status && prev.postedDate) return { status, postedDate: prev.postedDate };
  // Phase 4A.5.17: a pending item dated before the account was added, now posted: it wasn't in the opening balance
  if (prev && prev.status === 'pending') { const pd = postedDateOnManualPosting(ctx, accountId, date); if (pd) return { status, postedDate: pd }; }
  return { status };
}

/**
 * Phase 4A.5.17: the posting date to record when a pending item is marked posted by hand. Usually none (the real day
 * isn't known, so it counts from its own date); but for an item dated before its account was added, today, so it
 * keeps counting (it wasn't in the opening balance, which is the posted balance on the opening date).
 */
function postedDateOnManualPosting(ctx: Ctx, accountId: ID, date: ISODate): ISODate | undefined {
  const a = ctx.data.accounts.find((x) => x.id === accountId);
  return a && date < a.openingDate ? (ctx.today > a.openingDate ? ctx.today : a.openingDate) : undefined;
}

function buildTxs(ctx: Ctx, input: TxInput, ids: { id?: ID; pairId?: ID; groupId?: ID; createdAt?: number; prev?: Transaction; prevPair?: Transaction }): Transaction[] {
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) fail(tr('Enter an amount greater than zero.', 'Ingresa un monto mayor que cero.'), 'amount');
  const status: TxStatus = input.status ?? 'confirmed';
  const base = {
    date: input.date,
    status,
    merchant: input.merchant.trim(),
    notes: (input.notes ?? '').trim(),
    provenance: input.provenance ?? { source: 'manual' as const },
    createdAt: ids.createdAt ?? ctx.now,
    updatedAt: ctx.now,
    ...(input.occurrenceRef ? { occurrenceRef: input.occurrenceRef } : {}),
  };
  if (input.kind === 'transfer') {
    if (!input.toAccountId) fail(tr('Choose the account the money goes to.', 'Elige la cuenta a la que va el dinero.'), 'toAccountId');
    const groupId = ids.groupId ?? ctx.newId('tg');
    // Phase 4A.5.14: each leg has its own status. On an edit that doesn't change the sending status, the receiving leg
    // keeps its own (an older caller that doesn't know about legs can't post or un-post the other side by accident).
    const toStatus: TxStatus = input.toStatus ?? (ids.prev && ids.prevPair && ids.prev.status === status ? ids.prevPair.status : status);
    // Phase 4A.5.8: each leg is one account's effect; "already included" is decided per leg against that account's date.
    const legs: Transaction[] = [
      { ...base, ...settled(ctx, ids.prev, status, input.accountId, input.date), ...inclusionFor(ctx, input.accountId, input.date, status, input.includedInBalance, ids.prev), id: ids.id ?? ctx.newId('tx'), accountId: input.accountId, amountCents: -input.amountCents, kind: 'transfer', categoryId: null, transferGroupId: groupId, merchant: base.merchant || tr('Transfer', 'Transferencia') },
      { ...base, ...settled(ctx, ids.prevPair, toStatus, input.toAccountId!, input.date), ...inclusionFor(ctx, input.toAccountId!, input.date, toStatus, input.toIncludedInBalance, ids.prevPair), id: ids.pairId ?? ctx.newId('tx'), accountId: input.toAccountId!, amountCents: input.amountCents, kind: 'transfer', categoryId: null, transferGroupId: groupId, merchant: base.merchant || tr('Transfer', 'Transferencia') },
    ];
    const issues = validateTransferPair(legs, ctx.data.accounts);
    if (issues.length) throw new CommandError(issues);
    for (const l of legs) assertValid(l, ctx);
    return legs;
  }
  const sign = signFor(input.kind);
  let splits: Split[] | undefined;
  if (input.splits && input.splits.length > 0) splits = input.splits.map((s) => ({ categoryId: s.categoryId, amountCents: sign * s.amountCents }));
  const tx: Transaction = {
    ...base,
    ...settled(ctx, ids.prev, status, input.accountId, input.date),
    ...inclusionFor(ctx, input.accountId, input.date, status, input.includedInBalance, ids.prev),
    id: ids.id ?? ctx.newId('tx'),
    accountId: input.accountId,
    amountCents: sign * input.amountCents,
    kind: input.kind,
    categoryId: splits ? null : input.categoryId,
    ...(splits ? { splits } : {}),
    ...(input.refundOfId ? { refundOfId: input.refundOfId } : {}),
  };
  if (!tx.merchant && input.kind !== 'income') fail(tr('Add a merchant or description.', 'Agrega un comercio o una descripción.'), 'merchant');
  assertValid(tx, ctx);
  return [tx];
}

/**
 * Phase 4A.9: a link to a scheduled occurrence (Mark paid, the Add/Edit form's "This pays …", or a later manual link)
 * must name an occurrence that exists and isn't already recorded by another transaction (one transaction settles one
 * occurrence; no double counting), in the account the item is scheduled from. Amount and date may differ (the user
 * records what was actually paid); the link itself is always the user's explicit choice in these forms.
 */
function occurrenceRefProblem(ctx: Ctx, input: TxInput, ownIds: readonly ID[] = []): string | null {
  const ref = input.occurrenceRef;
  if (!ref) return null;
  const item = ctx.data.recurring.find((r) => r.id === ref.recurringId);
  if (!item) return tr('That scheduled item no longer exists.', 'Ese elemento programado ya no existe.');
  const other = ctx.data.transactions.find((t) => !ownIds.includes(t.id) && t.occurrenceRef?.recurringId === ref.recurringId && t.occurrenceRef.originalDate === ref.originalDate);
  if (other) return tr(`${item.name} due ${formatShortDate(ref.originalDate)} is already recorded by ${txLabel(other, ctx.data.settings.baseCurrency)}. A scheduled payment is settled by one transaction.`, `${item.name} del ${formatShortDate(ref.originalDate)} ya lo registra ${txLabel(other, ctx.data.settings.baseCurrency)}. Un pago programado se liquida con un solo movimiento.`);
  if (item.accountId !== input.accountId) return tr(`${item.name} is scheduled from ${ctx.data.accounts.find((a) => a.id === item.accountId)?.name ?? 'another account'}, not this account.`, `${item.name} se programó desde ${ctx.data.accounts.find((a) => a.id === item.accountId)?.name ?? 'otra cuenta'}, no desde esta cuenta.`);
  // Phase 4A.10: the type and direction must fit too (a refund never pays a bill; only a transfer is a transfer)
  const income = item.kind === 'income';
  const transfer = item.kind === 'transfer' || item.kind === 'savings';
  const fits = transfer ? input.kind === 'transfer' && (!item.toAccountId || input.toAccountId === item.toAccountId) : income ? input.kind === 'income' : input.kind === 'expense';
  if (!fits) return tr(`${item.name} is ${transfer ? `a scheduled transfer${item.toAccountId ? ` to ${ctx.data.accounts.find((a) => a.id === item.toAccountId)?.name ?? 'another account'}` : ''}` : income ? 'expected income' : 'a bill'}; a ${input.kind} can't record it.`, `${item.name} es ${transfer ? `una transferencia programada${item.toAccountId ? ` a ${ctx.data.accounts.find((a) => a.id === item.toAccountId)?.name ?? 'otra cuenta'}` : ''}` : income ? 'un ingreso esperado' : 'una factura'}; ${input.kind === 'income' ? 'un ingreso' : input.kind === 'expense' ? 'un gasto' : input.kind === 'transfer' ? 'una transferencia' : input.kind === 'refund' ? 'un reembolso' : 'un ajuste'} no puede registrarlo.`);
  return null;
}

/**
 * Phase 4A.10: the occurrence a link names, as the schedule shows it now (status included), or null when it is no
 * longer scheduled (the item was deleted, paused or ended, or the occurrence moved out of it).
 */
export function findOccurrence(data: WorkspaceData, ref: { recurringId: ID; originalDate: ISODate }, today: ISODate): Occurrence | null {
  return expandOccurrences(data.recurring, data.exceptions, data.transactions, { from: addDays(ref.originalDate, -62), to: addDays(ref.originalDate, 62), today }).find((o) => o.recurringId === ref.recurringId && o.originalDate === ref.originalDate) ?? null;
}

/** The leg of a transaction that stands for it in a scheduled-payment link (a transfer's sending side). */
const linkLeg = (data: WorkspaceData, t: Transaction): { leg: Transaction; legs: Transaction[]; toAccountId: ID | null } => {
  const legs = t.transferGroupId ? data.transactions.filter((x) => x.transferGroupId === t.transferGroupId) : [t];
  const leg = legs.find((l) => l.amountCents < 0) ?? legs[0]!;
  return { leg, legs, toAccountId: legs.find((l) => l.id !== leg.id)?.accountId ?? null };
};

export interface OccurrenceLinkCandidate {
  tx: Transaction;
  /** Evidence beyond amount and date (the item's name in the description, or the same payee linked before); never a choice. */
  evidence: 'name' | 'history' | null;
  /** The transaction's amount minus the scheduled amount (0 when equal, or when the scheduled amount isn't known). */
  amountDifferenceCents: Cents;
  daysFromDue: number;
  /** Phase 4A.11: days after the due date (negative: before it). */
  daysAfterDue: number;
}

/**
 * Phase 4A.10: existing transactions that could be the payment of this unpaid occurrence, for the user to choose from:
 * occurrenceLinkProblem is null (type, account, direction, unpaid, within 31 days, not linked elsewhere) AND the amount
 * fits the scheduled one (exact for a fixed amount, within 25% of an estimate) or the description names the item (or
 * the same payee paid it before). Ordered: evidence first, then the same amount, then the closest date. Nothing is
 * chosen: amount and date alone never prove a transaction paid a bill. (The link command itself accepts any amount:
 * the user's explicit choice records what was actually paid.)
 */
export function linkCandidatesForOccurrence(data: WorkspaceData, ref: { recurringId: ID; originalDate: ISODate }, today: ISODate, opts: { older?: boolean } = {}): { occurrence: Occurrence | null; candidates: OccurrenceLinkCandidate[] } {
  const o = findOccurrence(data, ref, today);
  if (!o || o.status === 'confirmed' || o.status === 'skipped') return { occurrence: o, candidates: [] };
  const older = !!opts.older && o.status === 'overdue'; // Phase 4A.11: only for an overdue occurrence, only when asked
  const seen = new Set<string>();
  const candidates: OccurrenceLinkCandidate[] = [];
  for (const t of data.transactions) {
    const { leg, toAccountId } = linkLeg(data, t);
    if (leg.id !== t.id || seen.has(leg.id)) continue;
    seen.add(leg.id);
    if (occurrenceLinkProblem(leg, o, { toAccountId, older })) continue;
    const evidence = occurrenceEvidence({ accountId: leg.accountId, date: leg.date, amountCents: leg.amountCents, merchant: leg.merchant }, o, data.transactions);
    // offered only when the amount fits the scheduled one (exact for a fixed amount, within 25% of an estimate) or
    // something names it; otherwise every purchase of the month would be listed
    const amt = Math.abs(leg.amountCents);
    const fits = o.amountBasis === 'fixed' || o.amountBasis === 'override' ? amt === o.amountCents : o.amountBasis === 'unknown' || o.amountBasis === 'card_balance' ? false : Math.abs(amt - o.amountCents) <= Math.max(100, Math.floor(o.amountCents / 4));
    if (!fits && !evidence) continue;
    candidates.push({ tx: leg, evidence, amountDifferenceCents: o.amountCents ? amt - o.amountCents : 0, daysFromDue: Math.abs(diffDays(leg.date, o.date)), daysAfterDue: diffDays(leg.date, o.date) });
  }
  candidates.sort((a, b) => Number(!a.evidence) - Number(!b.evidence) || Number(a.amountDifferenceCents !== 0) - Number(b.amountDifferenceCents !== 0) || a.daysFromDue - b.daysFromDue || (a.tx.id < b.tx.id ? -1 : 1));
  return { occurrence: o, candidates };
}

/**
 * Phase 4A.10: record that an EXISTING transaction is the payment (or receipt) of an unpaid occurrence: the user's
 * explicit choice (Mark paid → "it's this transaction"). Only the link is added (to every leg of a transfer): no new
 * transaction, and the amount, date, status, account, statement link and import identity stay exactly as they are. The
 * occurrence then counts as recorded and leaves the forecast, once. Refused (nothing changed) when
 * occurrenceLinkProblem says so, when the item is no longer scheduled, or when the transaction already records another
 * occurrence (unless `replace`: the user moves the link).
 */
export function linkTransactionToOccurrence(ctx: Ctx, txId: ID, ref: { recurringId: ID; originalDate: ISODate }, opts: { replace?: boolean; older?: boolean } = {}): Op[] {
  const t = ctx.data.transactions.find((x) => x.id === txId) ?? fail(tr('That transaction no longer exists.', 'Ese movimiento ya no existe.'), 'occurrence');
  const item = ctx.data.recurring.find((r) => r.id === ref.recurringId) ?? fail(tr('That scheduled item no longer exists.', 'Ese elemento programado ya no existe.'), 'occurrence');
  const o = findOccurrence(ctx.data, ref, ctx.today) ?? fail(tr(`${item.name} due ${formatShortDate(ref.originalDate)} is no longer scheduled (it was changed, paused or ended).`, `${item.name} del ${formatShortDate(ref.originalDate)} ya no está programado (se cambió, se pausó o terminó).`), 'occurrence');
  const { leg, legs, toAccountId } = linkLeg(ctx.data, t);
  const own = leg.occurrenceRef;
  if (own && own.recurringId === ref.recurringId && own.originalDate === ref.originalDate) fail(tr(`This transaction already records ${item.name} due ${formatShortDate(ref.originalDate)}.`, `Este movimiento ya registra ${item.name} del ${formatShortDate(ref.originalDate)}.`), 'occurrence');
  // Phase 4A.11: `older` (the user asked for older transactions) allows a late payment of an OVERDUE occurrence, up to 62
  // days after its due date; the occurrence's status is re-checked here against the current data
  const problem = occurrenceLinkProblem(leg, o, { toAccountId, ignoreOwnLink: !!opts.replace, older: !!opts.older });
  if (problem) fail(problem.replace(/ (due|del) (\d{4}-\d{2}-\d{2})/, (_m, w: string, d: string) => ` ${w} ${formatShortDate(d)}`), 'occurrence');
  return legs.map((l): Op => ({ t: 'put', table: 'transactions', value: { ...l, occurrenceRef: { recurringId: ref.recurringId, originalDate: ref.originalDate }, updatedAt: ctx.now } }));
}

/** Phase 4A.10: one existing transaction offered as an occurrence's payment, in words (date, description, amount, account, status, what fits). */
export function linkCandidateLabel(c: OccurrenceLinkCandidate, data: WorkspaceData, opts: { showDays?: boolean } = {}): string {
  const cur = data.accounts.find((a) => a.id === c.tx.accountId)?.currency ?? data.settings.baseCurrency;
  const parts = [formatShortDate(c.tx.date), c.tx.merchant || c.tx.kind, formatCents(c.tx.amountCents, cur, { sign: 'always' }), data.accounts.find((a) => a.id === c.tx.accountId)?.name ?? '', c.tx.status === 'pending' ? 'pending' : 'posted'];
  if (c.evidence === 'name') parts.push('the description names it');
  if (c.evidence === 'history') parts.push('this payee paid it before');
  if (c.amountDifferenceCents) parts.push(`differs from the scheduled amount by ${formatCents(c.amountDifferenceCents, cur, { sign: 'always' })}`);
  // Phase 4A.11: in the older list, how far each one is from the due date
  if (opts.showDays) parts.push(c.daysAfterDue === 0 ? tr('on the due date', 'en la fecha de vencimiento') : tr(`${Math.abs(c.daysAfterDue)} day${Math.abs(c.daysAfterDue) === 1 ? '' : 's'} ${c.daysAfterDue > 0 ? 'after' : 'before'} the due date`, `${Math.abs(c.daysAfterDue)} ${Math.abs(c.daysAfterDue) === 1 ? 'día' : 'días'} ${c.daysAfterDue > 0 ? 'después de' : 'antes de'} la fecha de vencimiento`));
  return parts.join(' · ');
}

/**
 * Phase 4A.11: the state of a transaction's scheduled-payment link, so the Edit form can always offer Unlink and say
 * why: 'ok' (the occurrence is on the schedule and the transaction still fits it), 'item_missing' (the scheduled item
 * was deleted), 'occurrence_missing' (the item no longer has that occurrence: its schedule was changed, it was paused
 * or ended), 'invalid' (the transaction no longer fits it: account, type or direction). Never moved anywhere
 * automatically; null when the transaction has no link.
 */
export function linkedOccurrenceState(data: WorkspaceData, txId: ID, today: ISODate): { state: 'ok' | 'item_missing' | 'occurrence_missing' | 'invalid'; ref: { recurringId: ID; originalDate: ISODate }; name: string | null } | null {
  const t = data.transactions.find((x) => x.id === txId);
  if (!t) return null;
  const { leg, legs, toAccountId } = linkLeg(data, t);
  const ref = legs.find((l) => l.occurrenceRef)?.occurrenceRef;
  if (!ref) return null;
  const item = data.recurring.find((r) => r.id === ref.recurringId);
  if (!item) return { state: 'item_missing', ref, name: null };
  const o = findOccurrence(data, ref, today);
  if (!o) return { state: 'occurrence_missing', ref, name: item.name };
  // structure only (type, account, direction): the date of a kept link may have been edited on purpose
  const structural = occurrenceLinkProblem({ ...leg, date: o.date, occurrenceRef: ref }, { ...o, status: 'confirmed' }, { toAccountId });
  return { state: structural ? 'invalid' : 'ok', ref, name: item.name };
}

/** Phase 4A.10: remove a transaction's scheduled-payment link (the occurrence is unpaid again; nothing else changes). */
export function unlinkTransactionFromOccurrence(ctx: Ctx, txId: ID): Op[] {
  const t = ctx.data.transactions.find((x) => x.id === txId) ?? fail(tr('That transaction no longer exists.', 'Ese movimiento ya no existe.'), 'occurrence');
  const { legs } = linkLeg(ctx.data, t);
  if (!legs.some((l) => l.occurrenceRef)) fail(tr('This transaction isn\'t linked to a scheduled payment.', 'Este movimiento no está vinculado a un pago programado.'), 'occurrence');
  return legs.map((l): Op => { const v: Transaction = { ...l, updatedAt: ctx.now }; delete v.occurrenceRef; return { t: 'put', table: 'transactions', value: v }; });
}

export function addTransaction(ctx: Ctx, input: TxInput): { ops: Op[]; txs: Transaction[]; warnings: string[] } {
  const occProblem = occurrenceRefProblem(ctx, input);
  if (occProblem) fail(occProblem, 'occurrence');
  const txs = buildTxs(ctx, input, {});
  const warnings: string[] = [];
  if (input.refundOfId) {
    const orig = ctx.data.transactions.find((t) => t.id === input.refundOfId);
    if (orig && input.amountCents > Math.abs(orig.amountCents)) warnings.push(tr('This refund is larger than the original purchase.', 'Este reembolso es mayor que la compra original.'));
  }
  return { ops: [...txs.map((value): Op => ({ t: 'put', table: 'transactions', value })), ...bumpBackupCounter(ctx, txs.length)], txs, warnings };
}

/**
 * Several transactions in one atomic change (Clarity Capture "Approve all"): every input is validated
 * with the same rules as a single add; if any one fails, nothing is saved.
 */
export function addTransactions(ctx: Ctx, inputs: readonly TxInput[]): { ops: Op[]; txs: Transaction[] } {
  if (inputs.length === 0) fail(tr('Nothing to save.', 'No hay nada que guardar.'));
  let data = ctx.data;
  const ops: Op[] = [];
  const txs: Transaction[] = [];
  inputs.forEach((input, i) => {
    let r: ReturnType<typeof addTransaction>;
    try {
      r = addTransaction({ ...ctx, data }, input);
    } catch (e) {
      if (e instanceof CommandError) throw new CommandError(e.issues.map((x) => ({ ...x, message: tr(`Item ${i + 1}: ${x.message}`, `Elemento ${i + 1}: ${x.message}`) })));
      throw e;
    }
    ops.push(...r.ops);
    txs.push(...r.txs);
    data = applyLocal(data, r.ops);
  });
  return { ops, txs };
}

/** Phase 4A.7: one approved Clarity Capture draft: a new transaction, or a confirmed return of a card payment. */
export type CaptureItem = { input: TxInput } | { paymentReturn: PaymentReturnInput };

/**
 * Phase 4A.7: save approved Capture drafts in one atomic change (like addTransactions: if any one fails, nothing is
 * saved). A draft confirmed as a returned card payment is recorded with recordPaymentReturn (the same accounting as
 * the Add form and the import review). Money coming in that could be the return of a card payment already recorded
 * is refused unless the user said it's separate (provenance.separateFrom covers every current suggestion), so a
 * captured return can never be saved as income by mistake, even if the payments changed since the review (another
 * tab). Payments captured in the same batch don't count: the user reviewed the drafts together.
 */
export function saveCaptured(ctx: Ctx, items: readonly CaptureItem[]): { ops: Op[]; txs: Transaction[]; /** What each item was saved as. */ ids: ID[][] } {
  if (items.length === 0) fail(tr('Nothing to save.', 'No hay nada que guardar.'));
  const before = ctx.data;
  let data = ctx.data;
  const ops: Op[] = [];
  const txs: Transaction[] = [];
  const ids: ID[][] = [];
  items.forEach((item, i) => {
    let r: { ops: Op[]; txs: Transaction[] };
    try {
      if ('paymentReturn' in item) {
        if (item.paymentReturn.replaceTxId) fail(tr('A captured return is always new.', 'Una devolución capturada siempre es nueva.'));
        r = recordPaymentReturn({ ...ctx, data }, item.paymentReturn);
      } else {
        const x = item.input;
        if (x.kind === 'income' || x.kind === 'refund') {
          const open = returnOptionsForEntry(before, { kind: x.kind, accountId: x.accountId, amountCents: x.amountCents, date: x.date, merchant: x.merchant });
          const separate = new Set(x.provenance?.separateFrom ?? []);
          const undecided = open.filter((m) => !separate.has(m.txId));
          if (undecided.length) fail(tr(`this could be the return of the card payment ${txLabel(before.transactions.find((t) => t.id === undecided[0]!.txId), before.settings.baseCurrency)}. Choose whether it is, or that it's separate income.`, `esto podría ser la devolución del pago de tarjeta ${txLabel(before.transactions.find((t) => t.id === undecided[0]!.txId), before.settings.baseCurrency)}. Elige si lo es o si es un ingreso aparte.`), 'return');
        }
        // Phase 9A: a link chosen in the review is made only if that occurrence is still open now (the schedule may have
        // changed since, e.g. in another tab); an earlier draft in this batch recording it counts too
        if (x.occurrenceRef) {
          const stale = occurrenceStillOpenProblem(data, x.occurrenceRef, ctx.today);
          if (stale) fail(stale, 'occurrence');
        }
        r = addTransaction({ ...ctx, data }, x);
      }
    } catch (e) {
      if (e instanceof CommandError) throw new CommandError(e.issues.map((x) => ({ ...x, message: tr(`Item ${i + 1}: ${x.message}`, `Elemento ${i + 1}: ${x.message}`) })));
      throw e;
    }
    ops.push(...r.ops);
    txs.push(...r.txs);
    ids.push(r.txs.map((t) => t.id));
    data = applyLocal(data, r.ops);
  });
  return { ops, txs, ids };
}

/** Phase 63: drafts approved together, and the transactions each one became. */
export interface CapturedBatch<D> { drafts: D[]; ids: ID[][] }
/** How many approved drafts are still recorded: one that was undone or deleted since is not said to be saved. */
export const capturedStill = (batches: readonly CapturedBatch<unknown>[], transactions: readonly Pick<Transaction, 'id'>[]): number => {
  if (!batches.length) return 0;
  const here = new Set(transactions.map((t) => t.id));
  return batches.reduce((n, b) => n + b.ids.filter((ids) => ids.some((id) => here.has(id))).length, 0);
};

/**
 * Phase 9A: the scheduled payment a NEW transaction most likely records, by the existing Phase 4A.9 rule
 * (`suggestOccurrenceLink`: amount and date alone are never strong; strong only with name or history evidence and no
 * ambiguity), over the same window the Add forms always used (40 days before the date to 10 after). Shared by the Add
 * forms (web and mobile) and Clarity Capture, so every way of entering a payment offers the same link. Refunds never
 * settle anything. `amountCents` is the positive amount as typed.
 */
export function occurrenceSuggestionFor(
  data: { recurring: readonly WorkspaceData['recurring'][number][]; exceptions: readonly WorkspaceData['exceptions'][number][]; transactions: readonly Transaction[] }, today: ISODate,
  tx: { kind: Transaction['kind']; accountId: ID; date: ISODate; amountCents: Cents; merchant: string; toAccountId?: ID | null },
): OccurrenceSuggestion | null {
  if (tx.kind === 'refund' || tx.kind === 'adjustment' || !(tx.amountCents > 0)) return null;
  const occ = expandOccurrences(data.recurring, data.exceptions, data.transactions, { from: addDays(tx.date, -40), to: addDays(tx.date, 10), today });
  const signed = tx.kind === 'income' ? tx.amountCents : -tx.amountCents;
  return suggestOccurrenceLink({ accountId: tx.accountId, date: tx.date, amountCents: signed, merchant: tx.merchant, kind: tx.kind, toAccountId: tx.kind === 'transfer' ? tx.toAccountId || null : null }, occ, data.transactions);
}

/**
 * Phase 9A: why a link chosen during a review can no longer be made (the schedule changed before saving: the item was
 * deleted, paused or ended, the occurrence moved away, was skipped, or another transaction now records it), or null.
 * Saving never links to an occurrence that isn't open any more.
 */
export function occurrenceStillOpenProblem(data: WorkspaceData, ref: { recurringId: ID; originalDate: ISODate }, today: ISODate): string | null {
  const o = findOccurrence(data, ref, today);
  const name = data.recurring.find((r) => r.id === ref.recurringId)?.name ?? tr('That scheduled payment', 'Ese pago programado');
  if (!o) return tr(`${name} due ${formatShortDate(ref.originalDate)} is no longer in your schedule. Review the link again.`, `${name} del ${formatShortDate(ref.originalDate)} ya no está en tu programación. Revisa el vínculo de nuevo.`);
  if (o.status === 'skipped') return tr(`${name} due ${formatShortDate(ref.originalDate)} was skipped since you reviewed this. Review the link again.`, `${name} del ${formatShortDate(ref.originalDate)} se omitió desde que revisaste esto. Revisa el vínculo de nuevo.`);
  if (o.status === 'confirmed') return tr(`${name} due ${formatShortDate(ref.originalDate)} is already recorded. A scheduled payment is settled by one transaction.`, `${name} del ${formatShortDate(ref.originalDate)} ya está registrado. Un pago programado se liquida con un solo movimiento.`);
  return null;
}

/** Transfer legs are always edited together. */
export function updateTransaction(ctx: Ctx, id: ID, input: TxInput): { ops: Op[]; txs: Transaction[] } {
  const existing = ctx.data.transactions.find((t) => t.id === id) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.'));
  // Phase 4A.5.8: an adjustment is a reconciliation record; editing it as an expense or income would flip its sign.
  if (existing.kind === 'adjustment') fail(tr('Balance adjustments can’t be edited. Delete it, or use Update balance again.', 'Los ajustes de saldo no se pueden editar. Elimínalo o usa Actualizar saldo de nuevo.'));
  // Phase 4A.7: a payment with returns, or a return, keeps the relationship between them (see returnEditProblem)
  const retProblem = returnEditProblem(ctx.data, existing, input);
  if (retProblem) fail(retProblem, 'return');
  const legs = existing.transferGroupId ? ctx.data.transactions.filter((t) => t.transferGroupId === existing.transferGroupId) : [existing];
  const source = legs.find((l) => l.amountCents < 0) ?? legs[0]!;
  const pair = legs.find((l) => l.id !== source.id);
  // Phase 4A.9: a NEW link to a scheduled occurrence is checked (an unchanged one is kept as it is)
  const prevRef = existing.occurrenceRef;
  if (input.occurrenceRef && !(prevRef && prevRef.recurringId === input.occurrenceRef.recurringId && prevRef.originalDate === input.occurrenceRef.originalDate)) {
    const occProblem = occurrenceRefProblem(ctx, input, legs.map((l) => l.id));
    if (occProblem) fail(occProblem, 'occurrence');
  } else if (prevRef && ctx.data.recurring.some((r) => r.id === prevRef.recurringId)) {
    // Phase 4A.10: an edit that keeps the link must still fit it (account, type, direction); otherwise refused, with
    // the way out: unlink first. (Amount and date may change: the link records what was actually paid.)
    const kept = occurrenceRefProblem(ctx, { ...input, occurrenceRef: prevRef }, legs.map((l) => l.id));
    if (kept) fail(tr(`This transaction is recorded as paying a scheduled item, and this change doesn't fit it: ${kept} Unlink it first, or keep its account and type.`, `Este movimiento está registrado como pago de un elemento programado, y este cambio no encaja: ${kept} Desvincúlalo primero o mantén su cuenta y su tipo.`), 'occurrence');
  }
  const ops: Op[] = legs.map((l): Op => ({ t: 'del', table: 'transactions', id: l.id }));
  const txs = buildTxs(ctx, { ...input, ...(existing.occurrenceRef && !input.occurrenceRef ? { occurrenceRef: existing.occurrenceRef } : {}) }, {
    id: source.id,
    ...(pair ? { pairId: pair.id } : {}),
    ...(existing.transferGroupId ? { groupId: existing.transferGroupId } : {}),
    createdAt: existing.createdAt,
    prev: source,
    ...(pair ? { prevPair: pair } : {}),
  });
  for (const t of txs) {
    const prev = legs.find((l) => l.id === t.id);
    if (prev?.provenance) t.provenance = prev.provenance;
    if (prev?.statementMatch) t.statementMatch = prev.statementMatch; // Phase 4A.5.10: the link survives edits
    if (prev?.returnOf) t.returnOf = prev.returnOf; // Phase 4A.7: an edited return is still that payment's return
  }
  for (const [i, t] of txs.entries()) txs[i] = afterEditReviewed(t); // Phase 22: saving the form with a category settles To review
  // put after del for the same ids → final state is the put
  return { ops: [...ops.filter((o) => o.t === 'del' && !txs.some((t) => t.id === o.id)), ...txs.map((value): Op => ({ t: 'put', table: 'transactions', value }))], txs };
}

export function deleteTransaction(ctx: Ctx, id: ID): Op[] {
  const t = ctx.data.transactions.find((x) => x.id === id) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.'));
  // Phase 4A.7: a card payment with recorded returns is never deleted together with them (that silently erased the
  // returns and their statement evidence); the user resolves the returns first. See deleteProblem.
  const problem = deleteProblem(ctx.data, id);
  if (problem) fail(problem, 'delete');
  // Phase 4A.5.14: a transfer's confirmed fee belongs to it and goes with it
  const legs = t.transferGroupId ? ctx.data.transactions.filter((x) => x.transferGroupId === t.transferGroupId || x.transferFeeOf === t.transferGroupId) : [t];
  return legs.map((l) => ({ t: 'del', table: 'transactions', id: l.id }));
}

/**
 * Phase 4A.7: delete several transactions at once (the Transactions list's bulk delete). Returns are deleted before
 * payments, so a payment selected together with all its returns can go; a payment whose returns aren't all selected is
 * refused (nothing is deleted). Transfer legs and fees go with their transfer, once.
 */
export function deleteTransactions(ctx: Ctx, ids: readonly ID[]): Op[] {
  const picked = ids.map((id) => ctx.data.transactions.find((x) => x.id === id) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.')));
  const order = [...picked].sort((a, b) => Number(!a.returnOf) - Number(!b.returnOf));
  let data = ctx.data;
  const ops: Op[] = [];
  const seen = new Set<string>();
  for (const t of order) {
    if (seen.has(t.transferGroupId ?? t.id)) continue;
    seen.add(t.transferGroupId ?? t.id);
    const o = deleteTransaction({ ...ctx, data }, t.id);
    ops.push(...o);
    data = applyLocal(data, o);
  }
  return ops;
}

/**
 * Phase 4A.7: the returns recorded against a card payment (one entry per return: the leg in the account the money came
 * back to, i.e. the side opposite the payment's sending leg), oldest first. Empty for anything that isn't a payment.
 */
export function paymentReturns(data: WorkspaceData, groupId: string | undefined): Transaction[] {
  if (!groupId) return [];
  const send = data.transactions.find((t) => t.transferGroupId === groupId && !t.returnOf && t.amountCents < 0);
  return data.transactions
    .filter((t) => t.returnOf === groupId && (send ? t.accountId === send.accountId : t.amountCents > 0))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
}

/** Phase 4A.7: one return in words, with where it came from and how to remove it. */
function returnLabel(data: WorkspaceData, r: Transaction): string {
  const cur = data.accounts.find((a) => a.id === r.accountId)?.currency ?? data.settings.baseCurrency;
  const legs = data.transactions.filter((t) => t.transferGroupId === r.transferGroupId);
  const batchId = legs.map((l) => l.provenance.importBatchId).find(Boolean);
  const batch = batchId ? data.importBatches.find((b) => b.id === batchId && !b.undoneAt) : undefined;
  return `“${r.merchant || 'Returned payment'}” (${formatShortDate(r.date)}, ${formatCents(Math.abs(r.amountCents), cur)}${batch ? `, recorded by the import of ${batch.fileName}` : ''})`;
}

/** Phase 4A.7: what the user must do with a payment's returns before the payment can be changed or removed. */
function resolveReturnsHint(data: WorkspaceData, returns: readonly Transaction[]): string {
  const imported = returns.some((r) => data.transactions.some((t) => t.transferGroupId === r.transferGroupId && t.provenance.importBatchId && data.importBatches.some((b) => b.id === t.provenance.importBatchId && !b.undoneAt)));
  return imported ? tr('Undo the import that recorded a return (Import history), or delete the return itself, first.', 'Primero deshaz la importación que registró una devolución (Historial de importaciones) o elimina la devolución.') : tr('Delete the return first (it is listed with your transactions as “Returned card payment”).', 'Primero elimina la devolución (aparece en tus movimientos como “Pago de tarjeta devuelto”).');
}

/**
 * Phase 4A.7: why this transaction can't be deleted now, or null. A card payment that has returns recorded against it
 * can't be deleted: the returns would be left describing money coming back from a payment that no longer exists.
 * Deleting a return itself is always allowed (the payment counts as paying the card again).
 */
export function deleteProblem(data: WorkspaceData, id: ID): string | null {
  const t = data.transactions.find((x) => x.id === id);
  if (!t || !t.transferGroupId || t.returnOf) return null;
  const returns = paymentReturns(data, t.transferGroupId);
  if (!returns.length) return null;
  return tr(`This card payment can't be deleted while ${returns.length === 1 ? 'a return is' : `${returns.length} returns are`} recorded against it: ${returns.map((r) => returnLabel(data, r)).join('; ')}. ${resolveReturnsHint(data, returns)}`, `Este pago de tarjeta no se puede eliminar mientras ${returns.length === 1 ? 'haya una devolución registrada' : `haya ${returns.length} devoluciones registradas`} contra él: ${returns.map((r) => returnLabel(data, r)).join('; ')}. ${resolveReturnsHint(data, returns)}`);
}

/**
 * Phase 4A.7: why this edit would break a payment's returns, or null. A card payment with returns keeps its accounts
 * (the money came back to the account it left), stays a transfer, can't be dated after its first return, and can't be
 * made smaller than what was returned. A return keeps its accounts and can't be dated before the payment or exceed
 * what is left of it. Descriptions, notes, categories and statuses can still change.
 */
export function returnEditProblem(data: WorkspaceData, existing: Transaction, input: TxInput): string | null {
  const cur = (accountId: ID) => data.accounts.find((a) => a.id === accountId)?.currency ?? data.settings.baseCurrency;
  if (existing.transferGroupId && !existing.returnOf) {
    const returns = paymentReturns(data, existing.transferGroupId);
    if (!returns.length) return null;
    const legs = data.transactions.filter((t) => t.transferGroupId === existing.transferGroupId);
    const source = legs.find((l) => l.amountCents < 0)!;
    const pair = legs.find((l) => l.id !== source.id)!;
    const st = paymentReturnStatus(existing.transferGroupId, data.transactions);
    const c = cur(source.accountId);
    const what = tr(`This card payment has ${formatCents(st.returnedCents, c)} returned (${returns.map((r) => returnLabel(data, r)).join('; ')})`, `A este pago de tarjeta se le devolvieron ${formatCents(st.returnedCents, c)} (${returns.map((r) => returnLabel(data, r)).join('; ')})`);
    const fix = tr(`To correct it, ${resolveReturnsHint(data, returns).replace(/^./, (x) => x.toLowerCase())}`, `Para corregirlo, ${resolveReturnsHint(data, returns).replace(/^./, (x) => x.toLowerCase())}`);
    if (input.kind !== 'transfer') return tr(`${what}, so it must stay a transfer. ${fix}`, `${what}, así que debe seguir siendo una transferencia. ${fix}`);
    if (input.accountId !== source.accountId || input.toAccountId !== pair.accountId) return tr(`${what}, so its accounts can't change: the money came back to ${data.accounts.find((a) => a.id === source.accountId)?.name ?? 'the account it was paid from'}. ${fix}`, `${what}, así que sus cuentas no pueden cambiar: el dinero regresó a ${data.accounts.find((a) => a.id === source.accountId)?.name ?? 'la cuenta desde la que se pagó'}. ${fix}`);
    if (input.amountCents < st.returnedCents) return tr(`${what}, so it can't be less than ${formatCents(st.returnedCents, c)}. ${fix}`, `${what}, así que no puede ser menor que ${formatCents(st.returnedCents, c)}. ${fix}`);
    if (input.date > returns[0]!.date) return tr(`${what}, so it can't be dated after its first return (${formatShortDate(returns[0]!.date)}). ${fix}`, `${what}, así que no puede tener fecha posterior a su primera devolución (${formatShortDate(returns[0]!.date)}). ${fix}`);
    return null;
  }
  if (existing.returnOf) {
    const legs = data.transactions.filter((t) => t.transferGroupId === existing.transferGroupId);
    const source = legs.find((l) => l.amountCents < 0)!;
    const pair = legs.find((l) => l.id !== source.id)!;
    const payment = data.transactions.filter((t) => t.transferGroupId === existing.returnOf);
    const st = paymentReturnStatus(existing.returnOf, data.transactions);
    const mine = Math.abs(source.amountCents);
    const c = cur(source.accountId);
    if (input.kind !== 'transfer' || input.accountId !== source.accountId || input.toAccountId !== pair.accountId) return tr('A returned card payment keeps its accounts and type. If it isn’t a return, delete it and enter the money again.', 'Un pago de tarjeta devuelto conserva sus cuentas y su tipo. Si no es una devolución, elimínalo e ingresa el dinero de nuevo.');
    if (input.amountCents > st.remainingCents + mine) return tr(`Only ${formatCents(st.remainingCents + mine, c)} of this ${formatCents(st.paymentCents, c)} payment can be returned (other returns already cover the rest). Returns can't exceed the payment.`, `Solo se pueden devolver ${formatCents(st.remainingCents + mine, c)} de este pago de ${formatCents(st.paymentCents, c)} (otras devoluciones ya cubren el resto). Las devoluciones no pueden superar el pago.`);
    const paidOn = payment.map((p) => p.date).sort()[0];
    if (paidOn && input.date < paidOn) return tr(`A return can't be dated before the payment (${formatShortDate(paidOn)}).`, `Una devolución no puede tener fecha anterior al pago (${formatShortDate(paidOn)}).`);
  }
  return null;
}

// ───────────────────────── recurring ─────────────────────────

export interface RecurringInput {
  name: string;
  kind: RecurringKind;
  accountId: ID;
  toAccountId?: ID;
  categoryId: ID | null;
  schedule: Schedule;
  amount: RecurringAmount;
  weekendRule?: WeekendRule;
  startDate?: ISODate;
  endDate?: ISODate;
}

function validateRecurring(ctx: Ctx, input: RecurringInput) {
  if (!input.name.trim()) fail(tr('Give it a name.', 'Ponle un nombre.'), 'name');
  if (!ctx.data.accounts.some((a) => a.id === input.accountId)) fail(tr('Choose an account.', 'Elige una cuenta.'), 'accountId');
  if ((input.kind === 'transfer' || input.kind === 'savings') && !input.toAccountId) fail(tr('Choose the destination account.', 'Elige la cuenta de destino.'), 'toAccountId');
  if (input.toAccountId && input.toAccountId === input.accountId) fail(tr('Choose two different accounts.', 'Elige dos cuentas distintas.'), 'toAccountId');
  if (input.amount.type === 'card_full_balance') {
    const to = ctx.data.accounts.find((a) => a.id === input.toAccountId);
    if (to?.type !== 'credit_card') fail(tr('Full-balance payments must go to a credit card.', 'Los pagos del saldo total deben ir a una tarjeta de crédito.'), 'toAccountId');
  }
  if ((input.amount.type === 'fixed' || input.amount.type === 'variable') && (!Number.isSafeInteger(input.amount.cents) || input.amount.cents <= 0)) {
    fail(tr('Enter an amount greater than zero, or choose “It varies”.', 'Ingresa un monto mayor que cero o elige “Varía”.'), 'amount');
  }
  if (input.amount.type === 'unknown' && input.kind !== 'income') fail(tr('Bills need an amount. Use an estimate if it varies.', 'Las facturas necesitan un monto. Usa un estimado si varía.'), 'amount');
}

/** Phase 63: something that happens once has no weekend rule and no end; one left over from another choice in the form could hide it. */
const onItsDay = (input: RecurringInput): RecurringInput => {
  if (input.schedule.freq !== 'once') return input;
  const { endDate: _none, ...rest } = input;
  return { ...rest, weekendRule: 'none' };
};

export function createRecurring(ctx: Ctx, raw: RecurringInput): { ops: Op[]; item: RecurringItem } {
  const input = onItsDay(raw);
  validateRecurring(ctx, input);
  const when = scheduleProblem(input.schedule, input.weekendRule ?? 'none', ctx.today, input.endDate);
  if (when) fail(when.message, when.field);
  const item: RecurringItem = {
    id: ctx.newId('rec'),
    name: input.name.trim(),
    kind: input.kind,
    accountId: input.accountId,
    ...(input.toAccountId ? { toAccountId: input.toAccountId } : {}),
    categoryId: input.categoryId,
    schedule: input.schedule,
    amount: input.amount,
    weekendRule: input.weekendRule ?? 'none',
    startDate: input.startDate ?? '2000-01-01',
    ...(input.endDate ? { endDate: input.endDate } : {}),
    trackFrom: ctx.today,
    paused: false,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  return { ops: [{ t: 'put', table: 'recurring', value: item }], item };
}

export function updateRecurring(ctx: Ctx, id: ID, raw: RecurringInput): Op[] {
  const prev = ctx.data.recurring.find((r) => r.id === id) ?? fail(tr('Not found.', 'No encontrado.'));
  const input = onItsDay(raw);
  validateRecurring(ctx, input);
  // Phase 63: a day it already had may stay (it can be overdue, or paid); a new one can't be behind us. An end date that has
  // come is how a repeating item is ended, and its row says so (itemWhen).
  const once = input.schedule.freq === 'once' ? input.schedule.date : null;
  if (once && once < ctx.today && !(prev.schedule.freq === 'once' && prev.schedule.date === once)) fail(DATE_PASSED(), 'date');
  const next: RecurringItem = {
    ...prev,
    name: input.name.trim(),
    kind: input.kind,
    accountId: input.accountId,
    categoryId: input.categoryId,
    schedule: input.schedule,
    amount: input.amount,
    weekendRule: input.weekendRule ?? prev.weekendRule,
    ...(input.startDate ? { startDate: input.startDate } : {}),
    updatedAt: ctx.now,
  };
  if (input.toAccountId) next.toAccountId = input.toAccountId;
  else delete next.toAccountId;
  if (input.endDate) next.endDate = input.endDate;
  else delete next.endDate;
  return [{ t: 'put', table: 'recurring', value: next }];
}

export function setRecurringPaused(ctx: Ctx, id: ID, paused: boolean): Op[] {
  const prev = ctx.data.recurring.find((r) => r.id === id) ?? fail(tr('Not found.', 'No encontrado.'));
  const next: RecurringItem = { ...prev, paused, updatedAt: ctx.now };
  if (paused) next.pausedFrom = ctx.today;
  else {
    delete next.pausedFrom;
    next.trackFrom = ctx.today; // do not report the paused period as overdue
  }
  return [{ t: 'put', table: 'recurring', value: next }];
}

export function deleteRecurring(ctx: Ctx, id: ID): Op[] {
  const ops: Op[] = [{ t: 'del', table: 'recurring', id }];
  for (const e of ctx.data.exceptions) if (e.recurringId === id) ops.push({ t: 'del', table: 'exceptions', id: e.id });
  return ops;
}

export function setOccurrenceException(
  ctx: Ctx,
  occ: Pick<Occurrence, 'recurringId' | 'originalDate'>,
  action: OccurrenceException['action'],
  extra: { newDate?: ISODate; amountCents?: Cents } = {},
): Op[] {
  if (!ctx.data.recurring.some((r) => r.id === occ.recurringId)) fail(tr('That scheduled item no longer exists.', 'Ese elemento programado ya no existe.')); // Phase 54
  if (action === 'move' && !extra.newDate) fail(tr('Choose the new date.', 'Elige la nueva fecha.'), 'date');
  if (action === 'override' && (!Number.isSafeInteger(extra.amountCents) || (extra.amountCents ?? 0) <= 0)) fail(tr('Enter an amount greater than zero.', 'Ingresa un monto mayor que cero.'), 'amount');
  const prev = ctx.data.exceptions.find((e) => e.recurringId === occ.recurringId && e.originalDate === occ.originalDate);
  if (action === 'move' && extra.newDate! < ctx.today) { // Phase 63: unless it stays where it is
    const at = prev?.action === 'move' && prev.newDate ? prev.newDate : applyWeekendRule(occ.originalDate, ctx.data.recurring.find((r) => r.id === occ.recurringId)!.weekendRule);
    if (extra.newDate !== at) fail(DATE_PASSED(), 'date');
  }
  const value: OccurrenceException = {
    id: prev?.id ?? ctx.newId('exc'),
    recurringId: occ.recurringId,
    originalDate: occ.originalDate,
    action,
    ...(extra.newDate ? { newDate: extra.newDate } : {}),
    ...(extra.amountCents !== undefined ? { amountCents: extra.amountCents } : {}),
    createdAt: prev?.createdAt ?? ctx.now,
    updatedAt: ctx.now,
  };
  return [{ t: 'put', table: 'exceptions', value }];
}

export function clearOccurrenceException(ctx: Ctx, occ: Pick<Occurrence, 'recurringId' | 'originalDate'>): Op[] {
  const prev = ctx.data.exceptions.find((e) => e.recurringId === occ.recurringId && e.originalDate === occ.originalDate);
  return prev ? [{ t: 'del', table: 'exceptions', id: prev.id }] : [];
}

/** "Mark paid / received": creates the real transaction linked to the occurrence. */
export function recordOccurrence(ctx: Ctx, occ: Occurrence, input: { date: ISODate; amountCents: Cents; accountId?: ID }): { ops: Op[]; txs: Transaction[] } {
  const item = ctx.data.recurring.find((r) => r.id === occ.recurringId) ?? fail(tr('Not found.', 'No encontrado.'));
  const kind: TxInput['kind'] = item.kind === 'income' ? 'income' : item.kind === 'transfer' || item.kind === 'savings' ? 'transfer' : 'expense';
  return addTransaction(ctx, {
    kind,
    accountId: input.accountId ?? item.accountId,
    ...(item.toAccountId ? { toAccountId: item.toAccountId } : {}),
    date: input.date,
    amountCents: input.amountCents,
    merchant: item.name,
    categoryId: kind === 'transfer' ? null : item.categoryId,
    occurrenceRef: { recurringId: occ.recurringId, originalDate: occ.originalDate },
  });
}

// ───────────────────────── categories ─────────────────────────

export function createCategory(ctx: Ctx, input: { name: string; kind: Category['kind']; icon?: string; group?: string }): { ops: Op[]; category: Category } {
  const name = input.name.trim();
  if (!name) fail(tr('Give the category a name.', 'Ponle un nombre a la categoría.'), 'name');
  if (ctx.data.categories.some((c) => !c.archived && c.name.toLowerCase() === name.toLowerCase())) fail(tr('A category with this name already exists.', 'Ya existe una categoría con este nombre.'), 'name');
  const category: Category = { id: ctx.newId('cat'), name, kind: input.kind, icon: input.icon ?? 'tag', group: input.group ?? 'Custom', archived: false, createdAt: ctx.now, updatedAt: ctx.now };
  return { ops: [{ t: 'put', table: 'categories', value: category }], category };
}

export function updateCategory(ctx: Ctx, id: ID, patch: Partial<Pick<Category, 'name' | 'archived' | 'icon' | 'budgetCents'>>): Op[] {
  const c = ctx.data.categories.find((x) => x.id === id) ?? fail(tr('Category not found.', 'No se encontró la categoría.'));
  if (patch.name !== undefined && !patch.name.trim()) fail(tr('Give the category a name.', 'Ponle un nombre a la categoría.'), 'name');
  if (patch.budgetCents !== undefined && patch.budgetCents !== null) {
    if (!Number.isSafeInteger(patch.budgetCents) || patch.budgetCents < 0) fail(tr('Enter a budget of zero or more.', 'Ingresa un presupuesto de cero o más.'), 'budget');
    if (c.kind !== 'expense') fail(tr('Only spending categories can have a budget.', 'Solo las categorías de gasto pueden tener presupuesto.'), 'budget');
  }
  return [{ t: 'put', table: 'categories', value: { ...c, ...patch, updatedAt: ctx.now } }];
}

/**
 * Phase 43: the budgets a person approved from a PDF, saved together (one Undo). Lines for the same category are added up;
 * a new category is made once for each name, and a name that already exists means that category. Replaces those
 * categories' budgets and touches no others.
 */
export function applyBudgetPlan(ctx: Ctx, lines: readonly { target: { categoryId: ID } | { newName: string }; cents: Cents }[]): Op[] {
  if (lines.length === 0) fail(tr('Choose at least one line.', 'Elige al menos una línea.'), 'budget');
  const sums = new Map<string, { target: { categoryId: ID } | { newName: string }; cents: Cents }>();
  for (const l of lines) {
    if (!Number.isSafeInteger(l.cents) || l.cents < 0) fail(tr('Enter a budget of zero or more.', 'Ingresa un presupuesto de cero o más.'), 'budget');
    let target = l.target;
    if ('newName' in target) {
      const name = target.newName.trim().toLowerCase();
      const same = ctx.data.categories.find((c) => !c.archived && c.kind === 'expense' && (c.name.toLowerCase() === name || localizedCategory(c).name.toLowerCase() === name));
      if (same) target = { categoryId: same.id };
    }
    const key = 'newName' in target ? `new:${target.newName.trim().toLowerCase()}` : target.categoryId;
    const before = sums.get(key);
    sums.set(key, { target: before?.target ?? target, cents: (before?.cents ?? 0) + l.cents });
  }
  return [...sums.values()].flatMap(({ target, cents }): Op[] => {
    if (!('newName' in target)) return updateCategory(ctx, target.categoryId, { budgetCents: cents });
    const { category } = createCategory(ctx, { name: target.newName, kind: 'expense' });
    return [{ t: 'put', table: 'categories', value: { ...category, budgetCents: cents } }];
  });
}

/**
 * Phase 56: what a person chose for Planning beside a budget PDF: new scheduled items, and new amounts for items already
 * there. An amount changes nothing else of its item; an estimate stays an estimate.
 */
export function applyPlanningChanges(ctx: Ctx, changes: { add: readonly RecurringInput[]; amounts: readonly { id: ID; cents: Cents }[] }): Op[] {
  return [
    ...changes.amounts.flatMap(({ id, cents }): Op[] => {
      const prev = ctx.data.recurring.find((r) => r.id === id) ?? fail(tr('That scheduled item no longer exists.', 'Ese elemento programado ya no existe.'));
      if (!Number.isSafeInteger(cents) || cents <= 0) fail(tr('Enter an amount greater than zero.', 'Ingresa un monto mayor que cero.'), 'amount');
      return [{ t: 'put', table: 'recurring', value: { ...prev, amount: { type: prev.amount.type === 'variable' ? 'variable' : 'fixed', cents }, updatedAt: ctx.now } }];
    }),
    ...changes.add.flatMap((input) => createRecurring(ctx, input).ops),
  ];
}

// ───────────────────────── import ─────────────────────────

export interface ImportDecision {
  candidate: ImportCandidate;
  /** Edited values from the review screen. */
  kind: 'expense' | 'income' | 'refund' | 'transfer';
  categoryId: ID | null;
  merchant: string;
  /** Required when kind is 'transfer'. */
  otherAccountId?: ID;
  linkOccurrence: boolean;
  /**
   * Phase 4A.5.12: required when the row could be an existing transaction (its live match candidates, recomputed here
   * from the current data). { txId }: the row IS that transaction (pending → posted; a posted transfer leg → linked);
   * nothing new is added. { none, seen }: a different transaction, imported; `seen` must list EVERY current candidate.
   * Phase 4A.5.14: `snapshot` / `seen` carry what the user saw (CandidateSnapshot); a decision about a candidate that
   * changed since (amount, date, status, account, any edit, or linked by another import) is refused. A bare id is
   * checked against the review's own snapshot. `fee`: the user confirmed the difference on a transfer leg is a fee.
   */
  match?: { txId: ID; snapshot?: CandidateSnapshot; fee?: { feeCents: Cents } } | { none: true; seen: (ID | CandidateSnapshot)[] };
  /** Phase 4A.5.10 form, still accepted: same → { txId }; not same → { none, seen: [txId] }. */
  pendingResolution?: { txId: ID; same: boolean };
  /**
   * Phase 4A.8 (N1): for a row that could be the return of a card payment in this same statement
   * (candidate.statementReturnOf, re-derived here from the included rows): { paymentRow } the user confirmed it is the
   * return of that row's payment (that row must be imported in this commit as a transfer to a credit card);
   * { none } it is a separate transaction. Required whenever such a pairing is possible.
   */
  pairing?: { paymentRow: number } | { none: true };
}

export interface CommitImportInput {
  accountId: ID;
  fileName: string;
  fileHash: string;
  parserId: string;
  headerSignature: string;
  delimiter: string;
  settings: ImportSettings;
  decisions: ImportDecision[];
  totalRows: number;
  excludedCount: number;
  duplicateCount: number;
  errorCount: number;
  reconciliation: ReconciliationPreview | null;
  /** Explicit user choice to record the reconciliation difference as an adjustment. */
  applyAdjustment: boolean;
  /** Phase 4A.5.9: the user confirmed the difference isn't explained by the pending items the reconciliation names. */
  adjustmentUnrelatedToPending?: boolean;
  /**
   * Phase 4A.5.14: ids of existing transactions the review recognised as rows of this statement already in Clarity
   * (exact duplicates, left out). The commit re-checks every other row against the current data and refuses one that
   * is now already in Clarity (added or linked since the review opened, e.g. in another tab).
   */
  knownDuplicateIds?: ID[];
}

const txLabel = (t: Transaction | undefined, currency: string) => (t ? `“${t.merchant || t.kind}” (${formatShortDate(t.date)}, ${formatCents(t.amountCents, currency, { sign: 'always' })})` : tr('a transaction that no longer exists', 'un movimiento que ya no existe'));

/** Phase 4A.5.14: the category a confirmed transfer fee is filed under (the default "Fees & interest", if present). */
const feeCategory = (ctx: Ctx): ID | null => ctx.data.categories.find((c) => c.id === 'cat_fees' && !c.archived)?.id ?? null;

/**
 * Writes every approved row, the batch record and the saved column mapping in one atomic batch.
 * Phase 4A.5.14: each statement row affects only ITS account: linking a transfer leg posts that leg alone; a transfer
 * created from a row posts this account's leg and leaves the other account's leg pending (awaiting that bank), unless
 * that account's confirmed balance already includes it. Decisions are checked against the current data and refused
 * if anything they depend on changed since the review was built.
 */
export function commitImport(ctx: Ctx, input: CommitImportInput): { ops: Op[]; batch: ImportBatch; txs: Transaction[] } {
  const account = ctx.data.accounts.find((a) => a.id === input.accountId) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  const cur = account.currency;
  const batchId = ctx.newId('imp');
  const ops: Op[] = [];
  const txs: Transaction[] = [];
  const matchedIds = new Set<ID>();
  const returnedInCommit = new Map<ID, Cents>(); // Phase 4A.5.18: amount returned per payment by this commit
  const touched = new Map<ID, Transaction>(); // existing transactions changed by this commit (latest version)
  const get = (id: ID) => touched.get(id) ?? ctx.data.transactions.find((t) => t.id === id);
  const put = (t: Transaction) => touched.set(t.id, t);
  let created = 0, markedPosted = 0, fees = 0, returns = 0;
  const transferGroups = new Set<ID>();
  const acctTx = ctx.data.transactions.filter((t) => t.accountId === account.id);
  const known = new Set(input.knownDuplicateIds ?? []);
  // Phase 4A.8 (N1): same-statement returns, re-derived from the rows being imported (not trusted from the review)
  const pairs = statementReturnOptions(input.decisions.map((d) => d.candidate), account, ctx.data.accounts);
  const createdByRow = new Map<number, { out: Transaction; other: Transaction }>();
  const pairedReturns: { d: ImportDecision; paymentRow: number }[] = [];
  const linkedOccurrences = new Set<string>(); // Phase 4A.9: scheduled occurrences linked by this import
  for (const d of input.decisions) {
    const c = d.candidate;
    if (d.pairing && 'paymentRow' in d.pairing && d.match && 'txId' in d.match) fail(tr(`Row ${c.rowNumber}: choose either an existing transaction or the payment in row ${d.pairing.paymentRow}, not both.`, `Fila ${c.rowNumber}: elige un movimiento existente o el pago de la fila ${d.pairing.paymentRow}, no ambos.`), 'match');
    // Phase 4A.5.14 (D9): a row that wasn't already in Clarity when the review was built must not be now; otherwise
    // something else (another tab, an earlier commit of the same review) added or linked it since.
    if (c.duplicate?.level !== 'exact') {
      const ex = findExactDuplicate(c, acctTx, known);
      if (ex) fail(tr(`Row ${c.rowNumber}: this statement row is already in Clarity as ${txLabel(ex, cur)}; it was added or linked after this review was opened (for example in another tab). Review the statement again.`, `Fila ${c.rowNumber}: esta fila del estado de cuenta ya está en Clarity como ${txLabel(ex, cur)}; se agregó o vinculó después de abrir esta revisión (por ejemplo, en otra pestaña). Revisa el estado de cuenta de nuevo.`), 'stale');
    }
    // Phase 4A.5.12: the data layer decides with the CURRENT data, not the review's: which transactions could this row
    // be? (Those listed when the review was built stay included, even if posted since.) Never merged automatically.
    const live = findMatchCandidates(c, account, ctx.data.transactions, { alsoIds: (c.matchCandidates ?? []).map((m) => m.txId), accounts: ctx.data.accounts });
    const legacy: ImportDecision['match'] = d.pendingResolution ? (d.pendingResolution.same ? { txId: d.pendingResolution.txId } : { none: true as const, seen: [d.pendingResolution.txId] }) : undefined;
    const choice = d.match ?? legacy;
    const label = (id: ID) => txLabel(ctx.data.transactions.find((x) => x.id === id), cur);
    const reviewed = (id: ID): CandidateSnapshot | undefined => { const m = (c.matchCandidates ?? []).find((x) => x.txId === id); return m && snapshotOf(m); };
    const changed = (id: ID) => fail(tr(`Row ${c.rowNumber}: ${label(id)} changed after you reviewed this row (its amount, date, status or details, or it was linked to another statement row). Review it again.`, `Fila ${c.rowNumber}: ${label(id)} cambió después de que revisaste esta fila (su monto, fecha, estado o detalles, o se vinculó a otra fila del estado de cuenta). Revísala de nuevo.`), 'stale');
    if (choice && 'txId' in choice) {
      const cand = live.find((m) => m.txId === choice.txId) ?? fail(tr(`Row ${c.rowNumber}: ${label(choice.txId)} is no longer a possible match for this row; review it again.`, `Fila ${c.rowNumber}: ${label(choice.txId)} ya no es una coincidencia posible para esta fila; revísala de nuevo.`), 'match');
      const seenSnap = choice.snapshot ?? reviewed(choice.txId);
      if (!seenSnap || !sameSnapshot(seenSnap, snapshotOf(cand))) changed(choice.txId);
      // one link per transaction; one return per payment (Phase 4A.5.17: the same statement can hold a payment's debit
      // AND its return, so a link and a return of the same payment may appear together)
      // (Phase 4A.5.18: several partial returns of one payment may be in a statement; their total is capped below)
      if (cand.basis !== 'return' && matchedIds.has(choice.txId)) fail(tr(`Row ${c.rowNumber}: ${label(choice.txId)} is already chosen for another row of this statement.`, `Fila ${c.rowNumber}: ${label(choice.txId)} ya está elegido para otra fila de este estado de cuenta.`), 'match');
      // Phase 4A.5.17: the user confirmed this row is the RETURN of that card payment (rejected, returned or reversed).
      // Recorded as a transfer back (returnOf = the payment): this account's side is the statement row (posted); the
      // other side is pending, awaiting that institution. The payment itself is not changed or posted; it simply no
      // longer counts as paying the card. If the card issuer never posted the payment, the two card-side legs cancel.
      if (cand.basis === 'return') {
        if (choice.fee) fail(tr(`Row ${c.rowNumber}: a returned payment has no transfer fee to confirm.`, `Fila ${c.rowNumber}: un pago devuelto no tiene comisión de transferencia que confirmar.`), 'match');
        const leg = get(cand.txId)!;
        const already = returnedInCommit.get(leg.transferGroupId!) ?? 0;
        const r = buildPaymentReturn(ctx, {
          leg, accountId: account.id, amountCents: Math.abs(c.amountCents), date: c.date, status: 'confirmed', extraReturned: already,
          provenance: { source: 'import', importBatchId: batchId, rowNumber: c.rowNumber, rawDescription: c.rawDescription, rowDate: c.date, rowAmountCents: c.amountCents, ...(c.externalId ? { externalId: c.externalId } : {}) },
          note: tr(`confirmed when importing ${input.fileName} (row ${c.rowNumber})`, `confirmado al importar ${input.fileName} (fila ${c.rowNumber})`), where: tr(`Row ${c.rowNumber}: `, `Fila ${c.rowNumber}: `),
        });
        returnedInCommit.set(leg.transferGroupId!, already + Math.abs(c.amountCents));
        Object.assign(r.here, inclusionFor(ctx, account.id, c.date, 'confirmed', undefined, undefined));
        r.there.provenance = { source: 'import', importBatchId: batchId };
        txs.push(r.here, r.there);
        returns++;
        continue;
      }
      // Phase 4A.5.14: a transfer leg whose amount differs can only be linked with the difference explained as a fee
      // the user confirms; nothing else is recorded silently.
      if (cand.kind === 'transfer' && cand.differenceCents !== 0) {
        if (!cand.feeOption) fail(tr(`Row ${c.rowNumber}: ${label(cand.txId)} is a transfer of ${formatCents(cand.amountCents, cur, { sign: 'always' })}; the statement shows ${formatCents(c.amountCents, cur, { sign: 'always' })}. That difference can't be a transfer fee, so the row can't be linked to it. Leave the row out and check the transfer.`, `Fila ${c.rowNumber}: ${label(cand.txId)} es una transferencia de ${formatCents(cand.amountCents, cur, { sign: 'always' })}; el estado de cuenta muestra ${formatCents(c.amountCents, cur, { sign: 'always' })}. Esa diferencia no puede ser una comisión de transferencia, así que la fila no se puede vincular. Deja la fila fuera y revisa la transferencia.`), 'match');
        if (choice.fee?.feeCents !== cand.feeOption!.feeCents) fail(tr(`Row ${c.rowNumber}: the statement shows ${formatCents(c.amountCents, cur, { sign: 'always' })} for the transfer ${label(cand.txId)}. Confirm the ${formatCents(cand.feeOption!.feeCents, cur)} transfer fee, or leave the row out.`, `Fila ${c.rowNumber}: el estado de cuenta muestra ${formatCents(c.amountCents, cur, { sign: 'always' })} para la transferencia ${label(cand.txId)}. Confirma la comisión de transferencia de ${formatCents(cand.feeOption!.feeCents, cur)} o deja la fila fuera.`), 'match');
      } else if (choice.fee) fail(tr(`Row ${c.rowNumber}: there is no difference to record as a transfer fee.`, `Fila ${c.rowNumber}: no hay diferencia que registrar como comisión de transferencia.`), 'match');
      const leg = get(choice.txId)!;
      matchedIds.add(leg.id);
      const wasPending = leg.status === 'pending';
      if (wasPending) markedPosted++;
      const sm: NonNullable<Transaction['statementMatch']> = {
        importBatchId: batchId, rowNumber: c.rowNumber, date: c.date, rawDescription: c.rawDescription, ...(c.externalId ? { externalId: c.externalId } : {}),
        previousStatus: leg.status, amountCents: c.amountCents, setStatus: wasPending, ...(leg.postedDate ? { previousPostedDate: leg.postedDate } : {}),
      };
      const postedDate = wasPending ? (c.date > leg.date ? c.date : undefined) : leg.postedDate;
      const updated: Transaction = { ...leg, status: 'confirmed', updatedAt: ctx.now, statementMatch: sm };
      if (postedDate) updated.postedDate = postedDate; else delete updated.postedDate;
      const existingFee = feeOfLeg(leg, ctx.data.transactions);
      if (existingFee && existingFee.status === 'pending') {
        put({ ...existingFee, status: 'confirmed', ...(postedDate ? { postedDate } : {}), updatedAt: ctx.now });
        sm.postedFeeTxId = existingFee.id;
      }
      if (cand.feeOption && choice.fee) {
        const opt = cand.feeOption;
        const partner = get(ctx.data.transactions.find((t) => t.transferGroupId === leg.transferGroupId && t.id !== leg.id)!.id)!;
        const feeTx: Transaction = {
          id: ctx.newId('tx'), accountId: opt.chargedToAccountId, date: leg.date, amountCents: -opt.feeCents, kind: 'expense', status: 'confirmed',
          merchant: tr('Transfer fee', 'Comisión de transferencia'), categoryId: feeCategory(ctx), notes: tr(`Fee on the transfer “${leg.merchant || 'Transfer'}”, confirmed when importing ${input.fileName} (row ${c.rowNumber}).`, `Comisión de la transferencia “${leg.merchant || 'Transferencia'}”, confirmada al importar ${input.fileName} (fila ${c.rowNumber}).`),
          transferFeeOf: leg.transferGroupId!, provenance: { source: 'import', importBatchId: batchId }, createdAt: ctx.now, updatedAt: ctx.now,
        };
        if (leg.amountCents > 0) {
          // Phase 4A.8 (N2): checked here too (not only by the matching layer): the transfer can't become less than what
          // was already returned of it
          const returnedAlready = returnedBlocksFee(leg, c.amountCents, [...ctx.data.transactions, ...txs]);
          if (returnedAlready !== null) fail(tr(`Row ${c.rowNumber}: ${formatCents(returnedAlready, cur)} of the payment ${label(cand.txId)} was already returned, so it can't become ${formatCents(c.amountCents, cur)} with a ${formatCents(opt.feeCents, cur)} fee. Returns can't exceed the payment. Remove the return first, or leave the row out.`, `Fila ${c.rowNumber}: ya se devolvieron ${formatCents(returnedAlready, cur)} del pago ${label(cand.txId)}, así que no puede convertirse en ${formatCents(c.amountCents, cur)} con una comisión de ${formatCents(opt.feeCents, cur)}. Las devoluciones no pueden superar el pago. Elimina primero la devolución o deja la fila fuera.`), 'match');
          // receiving leg: what arrived is the transfer amount (both sides); the fee is charged to the sending account
          // with the sending leg's own status, so the sending total (and that bank's balance) is unchanged
          sm.fee = { feeTxId: feeTx.id, previousPrincipalCents: leg.amountCents };
          updated.amountCents = c.amountCents;
          put({ ...partner, amountCents: -c.amountCents, updatedAt: ctx.now });
          feeTx.status = partner.status;
          if (partner.postedDate) feeTx.postedDate = partner.postedDate;
        } else {
          // sending leg: more left this account than was transferred; the fee is charged here, the transfer is unchanged
          sm.fee = { feeTxId: feeTx.id, previousPrincipalCents: null };
          if (postedDate) feeTx.postedDate = postedDate;
        }
        assertValid(feeTx, ctx);
        txs.push(feeTx);
        fees++;
      }
      put(updated);
      if (leg.transferGroupId) transferGroups.add(leg.transferGroupId);
      continue;
    }
    // a row that had candidates when the review was built always needs a decision, even if they have been linked
    // since (e.g. the same review committed twice): it is never imported silently
    if (!choice && !live.length && c.matchCandidates?.length) fail(tr(`Row ${c.rowNumber}: this row needed a decision and the transactions it could be have changed; review it again.`, `Fila ${c.rowNumber}: esta fila necesitaba una decisión y los movimientos que podría ser cambiaron; revísala de nuevo.`), 'match');
    if (live.length && !choice) fail(tr(`Row ${c.rowNumber}: this could be ${live.length === 1 ? label(live[0]!.txId) : `one of ${live.length} transactions already in Clarity (${live.map((m) => label(m.txId)).join('; ')})`}. Choose which one, or confirm it's a different transaction.`, `Fila ${c.rowNumber}: esto podría ser ${live.length === 1 ? label(live[0]!.txId) : `uno de ${live.length} movimientos que ya están en Clarity (${live.map((m) => label(m.txId)).join('; ')})`}. Elige cuál o confirma que es un movimiento distinto.`), 'match');
    if (choice && 'none' in choice) {
      const seen = choice.seen.map((x) => (typeof x === 'string' ? reviewed(x) ?? ({ txId: x } as CandidateSnapshot) : x));
      const unseen = live.filter((m) => !seen.some((s) => s.txId === m.txId));
      if (unseen.length) fail(tr(`Row ${c.rowNumber}: ${unseen.map((m) => label(m.txId)).join('; ')} could also be this row and wasn't reviewed; review it again.`, `Fila ${c.rowNumber}: ${unseen.map((m) => label(m.txId)).join('; ')} también podría ser esta fila y no se revisó; revísala de nuevo.`), 'match');
      // Phase 4A.5.14 (D9): every candidate the user ruled out must be exactly as they saw it, and still a candidate
      // (not edited, posted, deleted, or linked to another statement row since).
      for (const s of seen) { const m = live.find((x) => x.txId === s.txId); if (!m || !sameSnapshot(s, snapshotOf(m))) changed(s.txId); }
    }
    // Phase 4A.8 (N1): a row that could be the return of a card payment in this statement needs the user's decision
    const proposed = [...new Set([...(c.statementReturnOf ?? []).map((o) => o.paymentRow), ...(pairs.get(c.rowNumber) ?? []).map((o) => o.paymentRow)])];
    if (proposed.length && !d.pairing) fail(tr(`Row ${c.rowNumber}: this could be the return of the card payment in ${proposed.length === 1 ? `row ${proposed[0]}` : `rows ${proposed.join(', ')}`} of this statement. Choose whether it is, or that it's a separate transaction.`, `Fila ${c.rowNumber}: esto podría ser la devolución del pago de tarjeta de ${proposed.length === 1 ? `la fila ${proposed[0]}` : `las filas ${proposed.join(', ')}`} de este estado de cuenta. Elige si lo es o si es un movimiento aparte.`), 'match');
    if (d.pairing && 'paymentRow' in d.pairing) { pairedReturns.push({ d, paymentRow: d.pairing.paymentRow }); continue; } // recorded after the payment rows
    const separateFrom = choice && 'none' in choice ? live.map((m) => m.txId) : [];
    const provenance = {
      source: 'import' as const,
      importBatchId: batchId,
      rowNumber: c.rowNumber,
      rawDescription: c.rawDescription,
      rowDate: c.date,
      rowAmountCents: c.amountCents,
      ...(c.externalId ? { externalId: c.externalId } : {}),
    };
    // Phase 4A.9: a link to a scheduled item is checked against the CURRENT schedule and data, never trusted from the
    // review: the occurrence must still exist, be unpaid (not recorded by another transaction, not skipped), not be
    // linked by another row of this import, and this row must still fit it with the kind and account chosen.
    const occurrenceRef = d.linkOccurrence && c.occurrenceMatch ? { occurrenceRef: { recurringId: c.occurrenceMatch.recurringId, originalDate: c.occurrenceMatch.originalDate } } : {};
    if (d.linkOccurrence && c.occurrenceMatch) {
      const m = c.occurrenceMatch;
      const item = ctx.data.recurring.find((r) => r.id === m.recurringId);
      if (!item) fail(tr(`Row ${c.rowNumber}: the scheduled item “${m.name}” no longer exists. Review the statement again.`, `Fila ${c.rowNumber}: el elemento programado “${m.name}” ya no existe. Revisa el estado de cuenta de nuevo.`), 'stale');
      const occ = expandOccurrences(ctx.data.recurring, ctx.data.exceptions, ctx.data.transactions, { from: addDays(c.date, -45), to: addDays(c.date, 45), today: ctx.today }).find((o) => o.key === m.key);
      if (!occ) fail(tr(`Row ${c.rowNumber}: “${m.name}” due ${formatShortDate(m.originalDate)} is no longer scheduled (it was changed, paused or ended). Review the statement again.`, `Fila ${c.rowNumber}: “${m.name}” del ${formatShortDate(m.originalDate)} ya no está programado (se cambió, se pausó o terminó). Revisa el estado de cuenta de nuevo.`), 'stale');
      if (occ!.status === 'confirmed') fail(tr(`Row ${c.rowNumber}: “${m.name}” due ${formatShortDate(m.originalDate)} is already recorded by another transaction. Leave this row unlinked, or review it again.`, `Fila ${c.rowNumber}: “${m.name}” del ${formatShortDate(m.originalDate)} ya lo registra otro movimiento. Deja esta fila sin vincular o revísala de nuevo.`), 'stale');
      if (occ!.status === 'skipped') fail(tr(`Row ${c.rowNumber}: “${m.name}” due ${formatShortDate(m.originalDate)} was skipped. Leave this row unlinked, or review it again.`, `Fila ${c.rowNumber}: “${m.name}” del ${formatShortDate(m.originalDate)} se omitió. Deja esta fila sin vincular o revísala de nuevo.`), 'stale');
      if (linkedOccurrences.has(m.key)) fail(tr(`Row ${c.rowNumber}: “${m.name}” due ${formatShortDate(m.originalDate)} is already linked to another row of this statement. A scheduled payment is settled by one transaction.`, `Fila ${c.rowNumber}: “${m.name}” del ${formatShortDate(m.originalDate)} ya está vinculado a otra fila de este estado de cuenta. Un pago programado se liquida con un solo movimiento.`), 'occurrence');
      const asTx = { accountId: account.id, date: c.date, amountCents: c.amountCents, merchant: d.merchant || c.merchant || c.rawDescription, kind: d.kind, toAccountId: d.otherAccountId ?? null };
      if (!occurrenceEligible(asTx, occ!)) fail(tr(`Row ${c.rowNumber}: this row (${formatCents(c.amountCents, cur, { sign: 'always' })} on ${formatShortDate(c.date)}, ${d.kind}) can't be the payment of “${m.name}” due ${formatShortDate(occ!.date)}: the amount, date, direction, type or account don't fit. Leave it unlinked.`, `Fila ${c.rowNumber}: esta fila (${formatCents(c.amountCents, cur, { sign: 'always' })} el ${formatShortDate(c.date)}, ${d.kind}) no puede ser el pago de “${m.name}” del ${formatShortDate(occ!.date)}: el monto, la fecha, la dirección, el tipo o la cuenta no coinciden. Déjala sin vincular.`), 'occurrence');
      linkedOccurrences.add(m.key);
    }
    created++;
    if (d.kind === 'transfer') {
      if (!d.otherAccountId) fail(tr(`Row ${c.rowNumber}: choose the other account for this transfer.`, `Fila ${c.rowNumber}: elige la otra cuenta para esta transferencia.`));
      const groupId = ctx.newId('tg');
      const legA: Transaction = {
        id: ctx.newId('tx'), accountId: account.id, date: c.date, amountCents: c.amountCents, kind: 'transfer', status: 'confirmed',
        merchant: d.merchant || c.merchant || tr('Transfer', 'Transferencia'), categoryId: null, notes: '', transferGroupId: groupId, provenance: { ...provenance, ...(separateFrom.length ? { separateFrom } : {}) }, createdAt: ctx.now, updatedAt: ctx.now, ...occurrenceRef,
      };
      // Phase 4A.5.8: "already included" is decided per leg against each account's confirmed balance date (D6, D5).
      Object.assign(legA, inclusionFor(ctx, account.id, c.date, 'confirmed', undefined, undefined));
      // Phase 4A.5.14: the other account's bank hasn't necessarily posted its side: that leg is pending (awaiting its
      // statement), unless it is dated before that account's confirmed balance, which already includes it.
      const otherInc = inclusionFor(ctx, d.otherAccountId!, c.date, 'confirmed', undefined, undefined);
      const legB: Transaction = { ...legA, includedInBalance: undefined, includedAsOf: undefined, ...otherInc, status: otherInc.includedInBalance ? 'confirmed' : 'pending', id: ctx.newId('tx'), accountId: d.otherAccountId!, amountCents: -c.amountCents, provenance: { source: 'import', importBatchId: batchId } };
      if (!legB.includedInBalance) { delete legB.includedInBalance; delete legB.includedAsOf; }
      delete legB.occurrenceRef;
      const issues = validateTransferPair([legA, legB], ctx.data.accounts);
      if (issues.length) throw new CommandError(issues.map((i) => ({ ...i, message: tr(`Row ${c.rowNumber}: ${i.message}`, `Fila ${c.rowNumber}: ${i.message}`) })));
      txs.push(legA, legB);
      transferGroups.add(groupId);
      createdByRow.set(c.rowNumber, { out: legA, other: legB });
      continue;
    }
    const amount = d.kind === 'expense' ? -Math.abs(c.amountCents) : Math.abs(c.amountCents);
    if (Math.sign(amount) !== Math.sign(c.amountCents)) fail(tr(`Row ${c.rowNumber}: “${d.kind}” doesn't match the direction of the amount.`, `Fila ${c.rowNumber}: “${d.kind}” no coincide con la dirección del monto.`));
    const tx: Transaction = {
      id: ctx.newId('tx'), accountId: account.id, date: c.date, amountCents: amount, kind: d.kind, status: 'confirmed',
      merchant: d.merchant.trim() || c.merchant || c.rawDescription || tr('Imported transaction', 'Movimiento importado'), categoryId: d.categoryId, notes: '',
      // Phase 22: a category the user picked in the import review is settled; a suggestion they left alone, or none, waits in To review
      provenance: { ...provenance, ...(separateFrom.length ? { separateFrom } : {}), ...(d.categoryId === null ? { categoryReview: 'none' as const } : d.categoryId === c.categoryId ? { categoryReview: c.categorySource ?? 'rule' as const } : {}) },
      createdAt: ctx.now, updatedAt: ctx.now, ...occurrenceRef,
      // Phase 4A.5.8 (D6): a row dated before the account's confirmed balance date is already in that balance
      ...inclusionFor(ctx, account.id, c.date, 'confirmed', undefined, undefined),
    };
    const issues = validateTransaction(tx, ctx.data.accounts, ctx.data.categories);
    if (issues.length) throw new CommandError(issues.map((i) => ({ ...i, message: tr(`Row ${c.rowNumber}: ${i.message}`, `Fila ${c.rowNumber}: ${i.message}`) })));
    txs.push(tx);
  }
  // Phase 4A.8 (N1): returns of payments in this same statement, after every payment row is created. The payment row
  // must still be a proposed payment for this row (re-derived above), included, and imported as a transfer to a credit
  // card; the return uses the same builder (and cap) as every other return. Any problem refuses the whole import.
  for (const { d, paymentRow } of pairedReturns) {
    const c = d.candidate;
    const reviewed = (c.statementReturnOf ?? []).find((o: StatementReturnOption) => o.paymentRow === paymentRow) ?? fail(tr(`Row ${c.rowNumber}: row ${paymentRow} wasn't offered as the payment this row returns; review the statement again.`, `Fila ${c.rowNumber}: la fila ${paymentRow} no se ofreció como el pago que esta fila devuelve; revisa el estado de cuenta de nuevo.`), 'stale');
    const now = (pairs.get(c.rowNumber) ?? []).find((o) => o.paymentRow === paymentRow) ?? fail(tr(`Row ${c.rowNumber}: row ${paymentRow} can't be the payment this row returns (it is left out of this import, already in Clarity, or doesn't look like a card payment any more). Include row ${paymentRow}, or say this row is a separate transaction.`, `Fila ${c.rowNumber}: la fila ${paymentRow} no puede ser el pago que esta fila devuelve (quedó fuera de esta importación, ya está en Clarity o ya no parece un pago de tarjeta). Incluye la fila ${paymentRow} o indica que esta fila es un movimiento aparte.`), 'match');
    if (now.date !== reviewed.date || now.amountCents !== reviewed.amountCents || now.rawDescription !== reviewed.rawDescription) fail(tr(`Row ${c.rowNumber}: row ${paymentRow} changed after you reviewed it; review the statement again.`, `Fila ${c.rowNumber}: la fila ${paymentRow} cambió después de que la revisaste; revisa el estado de cuenta de nuevo.`), 'stale');
    const payDecision = input.decisions.find((x) => x.candidate.rowNumber === paymentRow);
    if (payDecision?.match && 'txId' in payDecision.match) fail(tr(`Row ${c.rowNumber}: row ${paymentRow} is linked to a transaction already in Clarity, so it isn't imported as a new payment. Choose that payment's return option for this row instead, or say this row is a separate transaction.`, `Fila ${c.rowNumber}: la fila ${paymentRow} está vinculada a un movimiento que ya está en Clarity, así que no se importa como pago nuevo. Elige la opción de devolución de ese pago para esta fila o indica que esta fila es un movimiento aparte.`), 'match');
    const pay = createdByRow.get(paymentRow) ?? fail(tr(`Row ${c.rowNumber}: import row ${paymentRow} as the card payment (a transfer to your credit card) to record this row as its return, or say this row is a separate transaction.`, `Fila ${c.rowNumber}: importa la fila ${paymentRow} como pago de tarjeta (una transferencia a tu tarjeta de crédito) para registrar esta fila como su devolución, o indica que esta fila es un movimiento aparte.`), 'match');
    const card = ctx.data.accounts.find((a) => a.id === pay.other.accountId);
    if (card?.type !== 'credit_card') fail(tr(`Row ${c.rowNumber}: row ${paymentRow} is imported as a transfer to ${card?.name ?? 'another account'}, which isn't a credit card, so this row can't be its returned card payment. Choose the card for row ${paymentRow}, or say this row is a separate transaction.`, `Fila ${c.rowNumber}: la fila ${paymentRow} se importa como transferencia a ${card?.name ?? 'otra cuenta'}, que no es una tarjeta de crédito, así que esta fila no puede ser su pago de tarjeta devuelto. Elige la tarjeta para la fila ${paymentRow} o indica que esta fila es un movimiento aparte.`), 'match');
    const g = pay.out.transferGroupId!;
    const already = returnedInCommit.get(g) ?? 0;
    // the payment as created by this commit; returns already recorded by this commit are counted by `extraReturned`
    const withNew: Ctx = { ...ctx, data: { ...ctx.data, transactions: [...ctx.data.transactions, pay.out, pay.other] } };
    const r = buildPaymentReturn(withNew, {
      leg: pay.out, accountId: account.id, amountCents: Math.abs(c.amountCents), date: c.date, status: 'confirmed', extraReturned: already,
      provenance: { source: 'import', importBatchId: batchId, rowNumber: c.rowNumber, rawDescription: c.rawDescription, rowDate: c.date, rowAmountCents: c.amountCents, ...(c.externalId ? { externalId: c.externalId } : {}) },
      note: tr(`confirmed when importing ${input.fileName} (row ${c.rowNumber}, the return of row ${paymentRow})`, `confirmado al importar ${input.fileName} (fila ${c.rowNumber}, la devolución de la fila ${paymentRow})`), where: tr(`Row ${c.rowNumber}: `, `Fila ${c.rowNumber}: `),
    });
    returnedInCommit.set(g, already + Math.abs(c.amountCents));
    Object.assign(r.here, inclusionFor(ctx, account.id, c.date, 'confirmed', undefined, undefined));
    r.there.provenance = { source: 'import', importBatchId: batchId };
    txs.push(r.here, r.there);
    returns++;
  }
  // Phase 4A.8 (N2): whatever this import did (fees, links, returns, in any row order), no card payment ends up with
  // more returned than its amount.
  {
    const after0 = [...ctx.data.transactions.filter((t) => !touched.has(t.id)), ...touched.values(), ...txs];
    const groups = new Set<string>([...transferGroups, ...txs.flatMap((t) => (t.returnOf ? [t.returnOf] : [])), ...[...touched.values()].flatMap((t) => (t.transferGroupId ? [t.transferGroupId] : []))]);
    for (const g of groups) {
      if (!after0.some((t) => t.returnOf === g)) continue;
      const st = paymentReturnStatus(g, after0);
      if (st.returnedCents > st.paymentCents) fail(tr(`This import would leave a card payment of ${formatCents(st.paymentCents, cur)} with ${formatCents(st.returnedCents, cur)} returned. Returns can't exceed the payment; nothing was imported. Review the statement again.`, `Esta importación dejaría un pago de tarjeta de ${formatCents(st.paymentCents, cur)} con ${formatCents(st.returnedCents, cur)} devueltos. Las devoluciones no pueden superar el pago; no se importó nada. Revisa el estado de cuenta de nuevo.`), 'match');
    }
  }
  for (const t of touched.values()) ops.push({ t: 'put', table: 'transactions', value: t });
  for (const t of txs) ops.push({ t: 'put', table: 'transactions', value: t });
  // transfers this import touched whose other side is still pending (awaiting the other bank)
  const after = [...ctx.data.transactions.filter((t) => !touched.has(t.id)), ...touched.values(), ...txs];
  // (a payment returned in this same import isn't awaiting anything: Phase 4A.5.17)
  const awaiting = [...transferGroups].filter((g) => after.some((t) => t.transferGroupId === g && t.status === 'pending') && !after.some((t) => t.returnOf === g)).length;
  for (const g of transferGroups) {
    const legs = after.filter((t) => t.transferGroupId === g);
    const issues = validateTransferPair(legs, ctx.data.accounts);
    if (issues.length) throw new CommandError(issues);
  }

  let adjustmentId: ID | undefined;
  if (input.applyAdjustment && input.reconciliation && input.reconciliation.differenceCents !== 0 && !input.reconciliation.note) {
    // Phase 4A.5.9: the same safeguard as Update balance: a difference that pending items could explain isn't recorded
    // until the user resolves them (mark posted) or confirms it isn't related; nothing is posted automatically.
    const named = [...(input.reconciliation.pendingMatches ?? []).flat(), ...(input.reconciliation.pendingPartial ?? [])];
    const items = [...new Map(named.map((t) => [t.id, t])).values()];
    const list = items.map((t) => tr(`${t.merchant || t.kind} ${formatCents(t.amountCents, account.currency, { sign: 'always' })} on ${formatShortDate(t.date)}`, `${t.merchant || t.kind} ${formatCents(t.amountCents, account.currency, { sign: 'always' })} el ${formatShortDate(t.date)}`)).join('; ');
    if (items.length && !input.adjustmentUnrelatedToPending) fail(tr(`The statement difference could be pending ${items.length === 1 ? 'item' : 'items'} that cleared: ${list}. Mark it posted first, or confirm the difference isn't related.`, `La diferencia del estado de cuenta podría ser ${items.length === 1 ? 'un elemento pendiente que ya se procesó' : 'elementos pendientes que ya se procesaron'}: ${list}. Márcalo como procesado primero o confirma que la diferencia no está relacionada.`), 'pending_match');
    const adj: Transaction = {
      id: ctx.newId('tx'), accountId: account.id, date: input.reconciliation.statementDate, amountCents: input.reconciliation.differenceCents,
      kind: 'adjustment', status: 'confirmed', merchant: tr('Balance adjustment', 'Ajuste de saldo'), categoryId: null, notes: items.length ? tr(`Confirmed not related to pending ${items.length === 1 ? 'item' : 'items'} (kept pending): ${list}`, `Confirmado sin relación con ${items.length === 1 ? 'el elemento pendiente' : 'los elementos pendientes'} (siguen pendientes): ${list}`) : '',
      adjustmentReason: tr(`Matched closing balance on imported statement ${input.fileName}`, `Saldo final coincidente con el estado de cuenta importado ${input.fileName}`), provenance: { source: 'import', importBatchId: batchId },
      createdAt: ctx.now, updatedAt: ctx.now,
    };
    ops.push({ t: 'put', table: 'transactions', value: adj });
    adjustmentId = adj.id;
  }

  const existingProfile = ctx.data.mappingProfiles.find((p) => p.headerSignature === input.headerSignature);
  const profile: MappingProfile = {
    id: existingProfile?.id ?? ctx.newId('map'),
    headerSignature: input.headerSignature,
    delimiter: input.delimiter,
    hasHeader: input.settings.hasHeader,
    columns: input.settings.columns,
    dateFormat: input.settings.dateFormat,
    decimalSeparator: input.settings.decimalSeparator,
    signConvention: input.settings.signConvention,
    createdAt: existingProfile?.createdAt ?? ctx.now,
    updatedAt: ctx.now,
  };
  if (input.settings.hasHeader) ops.push({ t: 'put', table: 'mappingProfiles', value: profile });

  const batch: ImportBatch = {
    id: batchId,
    fileName: input.fileName,
    fileHash: input.fileHash,
    parserId: input.parserId,
    mappingProfileId: input.settings.hasHeader ? profile.id : null,
    accountId: account.id,
    importedAt: ctx.now,
    counts: {
      rows: input.totalRows, imported: created, ...(matchedIds.size ? { matched: matchedIds.size } : {}), ...(markedPosted ? { markedPosted } : {}), ...(fees ? { fees } : {}),
      ...(awaiting ? { awaiting } : {}), ...(returns ? { returns } : {}), excluded: input.excludedCount, duplicates: input.duplicateCount, errors: input.errorCount,
    },
    reconciliation: input.reconciliation
      ? {
          statementBalanceCents: input.reconciliation.statementBalanceCents,
          statementBalanceDate: input.reconciliation.statementDate,
          appBalanceCents: input.reconciliation.appBalanceCents,
          differenceCents: input.reconciliation.differenceCents,
          runningBalanceConsistent: input.reconciliation.runningBalanceConsistent,
          ...(adjustmentId ? { adjustmentTransactionId: adjustmentId } : {}),
        }
      : null,
    undoneAt: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  ops.push({ t: 'put', table: 'importBatches', value: batch });
  ops.push(...bumpBackupCounter(ctx, txs.length));
  return { ops, batch, txs };
}

/**
 * Phase 4A.5.14: one option of a row's "Is this row one of these?" choice, as both apps show it: the label, why it
 * can't be chosen (a transfer whose amount differs by something that can't be a fee), and what choosing it does.
 */
export interface MatchOptionView { txId: ID; label: string; disabledReason: string | null; note: string; stale: boolean; fee: { feeCents: Cents } | null; isReturn: boolean }
export function matchOptionView(m: MatchCandidate, rowAmountCents: Cents, data: WorkspaceData, currency: string): MatchOptionView {
  const name = (id: ID) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const fmt = (c: Cents, sign = false) => formatCents(c, currency, sign ? { sign: 'always' } : {});
  const desc = candidateLabel(m, name(m.accountId), currency);
  const isTransfer = m.kind === 'transfer';
  if (m.basis === 'return') {
    const leg = data.transactions.find((t) => t.id === m.txId);
    const partner = leg?.transferGroupId ? data.transactions.find((t) => t.transferGroupId === leg.transferGroupId && t.id !== leg.id) : undefined;
    const card = [m.accountId, partner?.accountId].map((id) => data.accounts.find((a) => a.id === id)).find((a) => a?.type === 'credit_card');
    const paying = [m.accountId, partner?.accountId].map((id) => data.accounts.find((a) => a.id === id)).find((a) => a && a.type !== 'credit_card');
    const ri = m.returnInfo;
    const partial = !!ri && ri.remainingAfterCents > 0;
    const note = MATCH_RETURN_NOTE(paying?.name ?? tr('the paying account', 'la cuenta que paga'), card?.name ?? tr('the card', 'la tarjeta')) + (partial ? ` ${MATCH_PARTIAL_RETURN_NOTE(fmt(ri!.returnCents), fmt(ri!.paymentCents), fmt(ri!.remainingAfterCents), card?.name ?? 'the card')}` : '');
    return { txId: m.txId, label: `${partial ? MATCH_PARTIAL_RETURN_LABEL : MATCH_RETURN_LABEL}: ${desc}`, disabledReason: null, note, stale: false, fee: null, isReturn: true };
  }
  const fee = isTransfer && m.differenceCents !== 0 && m.feeOption ? m.feeOption : null;
  const leg = data.transactions.find((t) => t.id === m.txId);
  const other = leg?.transferGroupId ? data.transactions.find((t) => t.transferGroupId === leg.transferGroupId && t.id !== leg.id) : undefined;
  const notes = [m.status === 'pending' ? MATCH_PENDING_NOTE : MATCH_POSTED_NOTE];
  if (other) notes.push(MATCH_TRANSFER_NOTE(name(other.accountId)));
  if (fee) notes.push(MATCH_FEE_NOTE(fmt(fee.feeCents), fmt(fee.principalCents), name(fee.chargedToAccountId)));
  else if (m.differenceCents !== 0 && !isTransfer) notes.push(MATCH_AMOUNT_NOTE(fmt(m.amountCents, true), fmt(rowAmountCents, true), fmt(m.differenceCents, true)));
  return {
    txId: m.txId,
    label: fee ? `${MATCH_FEE_LABEL(fmt(fee.feeCents), name(fee.chargedToAccountId))}: ${desc}` : tr(`It's this one: ${desc}`, `Es este: ${desc}`),
    disabledReason: isTransfer && m.differenceCents !== 0 && !fee ? (m.feeBlockedByReturnsCents ? FEE_BLOCKED_BY_RETURNS(fmt(m.feeBlockedByReturnsCents), fmt(rowAmountCents)) : MATCH_NOT_FEE(fmt(m.differenceCents, true))) : null,
    note: notes.join(' '),
    stale: m.basis === 'stale',
    fee: fee ? { feeCents: fee.feeCents } : null,
    isReturn: false,
  };
}

/**
 * Phase 4A.5.14: the decision a review screen sends for a row, built from the candidates the user is looking at now
 * (their snapshots), so the data layer can refuse it if anything changed before the commit.
 */
export function matchDecision(choice: string | null, live: readonly MatchCandidate[]): ImportDecision['match'] {
  if (choice === null) return undefined;
  if (choice === 'none') return { none: true, seen: live.map(snapshotOf) };
  const m = live.find((x) => x.txId === choice);
  if (!m) return { txId: choice };
  const fee = m.kind === 'transfer' && m.differenceCents !== 0 && m.feeOption ? { fee: { feeCents: m.feeOption.feeCents } } : {};
  return { txId: choice, snapshot: snapshotOf(m), ...fee };
}

/** Phase 4A.5.18: what a row confirmed as a return records, in words (shown in place of its type and category). */
export function returnRowText(m: MatchCandidate, data: WorkspaceData): string {
  const leg = data.transactions.find((t) => t.id === m.txId);
  const partner = leg?.transferGroupId ? data.transactions.find((t) => t.transferGroupId === leg.transferGroupId && t.id !== leg.id) : undefined;
  const card = [m.accountId, partner?.accountId].map((id) => data.accounts.find((a) => a.id === id)).find((a) => a?.type === 'credit_card');
  const cur = data.settings.baseCurrency;
  const ri = m.returnInfo;
  const amt = ri ? formatCents(ri.returnCents, cur) : formatCents(Math.abs(m.amountCents), cur);
  return RETURN_ROW_TEXT(amt, formatCents(ri?.paymentCents ?? Math.abs(m.amountCents), cur), formatShortDate(m.date), card?.name ?? tr('the card', 'la tarjeta'));
}

/**
 * Phase 4A.5.17: does this choice LINK the row to an existing transaction (nothing new is added)? A confirmed return
 * is not a link: it adds the returned money (a new transaction), so the balance check counts the row like a new one.
 */
export function isLinkChoice(choice: string | null, live: readonly MatchCandidate[]): boolean {
  return choice !== null && choice !== 'none' && !isStatementReturnChoice(choice) && live.find((m) => m.txId === choice)?.basis !== 'return';
}

/**
 * Phase 4A.8 (N1): the review screens' choice for "this row is the return of the card payment in row N of this
 * statement" is the string `row:N` (other choices: a transaction id, 'none', or null).
 */
export const STATEMENT_RETURN_CHOICE = (paymentRow: number) => `row:${paymentRow}`;
export const isStatementReturnChoice = (choice: string | null): boolean => !!choice && /^row:\d+$/.test(choice);

/**
 * Phase 4A.8: everything a review row's choice sends to commitImport (match and pairing), the same for web, mobile and
 * tests. 'none' also says "not the return of a payment in this statement" when such a pairing was offered.
 */
export function rowChoiceDecision(choice: string | null, live: readonly MatchCandidate[], statementReturnOf: readonly StatementReturnOption[] = []): Pick<ImportDecision, 'match' | 'pairing'> {
  if (choice === null) return {};
  if (isStatementReturnChoice(choice)) return { pairing: { paymentRow: Number(choice.slice(4)) }, ...(live.length ? { match: { none: true, seen: live.map(snapshotOf) } } : {}) };
  return { match: matchDecision(choice, live), ...(choice === 'none' && statementReturnOf.length ? { pairing: { none: true } } : {}) };
}

/** Phase 4A.8 (N1): what a row confirmed as the return of a payment row of the same statement records, in words. */
export function statementReturnRowText(row: { amountCents: Cents }, opt: StatementReturnOption, currency: string): string {
  return STATEMENT_RETURN_ROW_TEXT(formatCents(row.amountCents, currency), formatCents(-opt.amountCents, currency), opt.paymentRow, formatShortDate(opt.date));
}

/** Phase 4A.5.14: what a linked row does to its own account's posted balance (for the review's balance check). */
export function postedByMatchOf(choice: string, live: readonly MatchCandidate[], rowAmountCents: Cents): ID | { txId: ID; effectCents: Cents } {
  const m = live.find((x) => x.txId === choice);
  return m && m.kind === 'transfer' && m.differenceCents !== 0 && m.feeOption ? { txId: choice, effectCents: rowAmountCents } : choice;
}

/**
 * Phase 4A.5.17/4A.5.18: the two legs of a RETURN of card payment `leg` belongs to (full or partial): a transfer back
 * (returnOf = the payment's group) of `amountCents` into `accountId` (the account the money comes back to, or the card
 * the reversal is charged back on), with `status`; the other side is pending, awaiting that institution. The payment
 * itself is never changed. Refused if the returns would exceed the payment, or the payment isn't a card payment.
 */
function buildPaymentReturn(ctx: Ctx, o: { leg: Transaction; accountId: ID; amountCents: Cents; date: ISODate; status: TxStatus; provenance: Provenance; note: string; where?: string; merchant?: string; extraReturned?: Cents }): { here: Transaction; there: Transaction } {
  const w = o.where ?? '';
  const { leg } = o;
  if (!leg.transferGroupId || leg.returnOf || leg.kind !== 'transfer' || leg.accountId !== o.accountId) fail(tr(`${w}that isn't a card payment from this account.`, `${w}no es un pago de tarjeta desde esta cuenta.`), 'return');
  const partner = ctx.data.transactions.find((t) => t.transferGroupId === leg.transferGroupId && t.id !== leg.id) ?? fail(tr(`${w}the other side of that payment is missing.`, `${w}falta el otro lado de ese pago.`), 'return');
  const accts = [leg.accountId, partner.accountId].map((id) => ctx.data.accounts.find((a) => a.id === id));
  if (accts.filter((a) => a?.type === 'credit_card').length !== 1) fail(tr(`${w}only a payment between a card and another account can be returned.`, `${w}solo se puede devolver un pago entre una tarjeta y otra cuenta.`), 'return');
  if (!Number.isSafeInteger(o.amountCents) || o.amountCents <= 0) fail(tr(`${w}enter the amount returned.`, `${w}ingresa el monto devuelto.`), 'amount');
  if (o.date < leg.date) fail(tr(`${w}a return can't be dated before the payment (${formatShortDate(leg.date)}).`, `${w}una devolución no puede tener fecha anterior al pago (${formatShortDate(leg.date)}).`), 'date');
  const st = paymentReturnStatus(leg.transferGroupId!, ctx.data.transactions);
  const left = st.remainingCents - (o.extraReturned ?? 0);
  const cur = ctx.data.accounts.find((a) => a.id === o.accountId)?.currency ?? ctx.data.settings.baseCurrency;
  if (o.amountCents > left) fail(tr(`${w}only ${formatCents(Math.max(0, left), cur)} of this ${formatCents(st.paymentCents, cur)} payment is left to return (${formatCents(st.paymentCents - Math.max(0, left), cur)} already returned). Returns can't exceed the payment.`, `${w}solo quedan ${formatCents(Math.max(0, left), cur)} de este pago de ${formatCents(st.paymentCents, cur)} por devolver (${formatCents(st.paymentCents - Math.max(0, left), cur)} ya devueltos). Las devoluciones no pueden superar el pago.`), 'amount');
  const sign = leg.amountCents < 0 ? 1 : -1; // money comes back opposite to the leg
  const groupId = ctx.newId('tg');
  const notes = tr(`${o.amountCents === st.paymentCents ? 'Return' : 'Partial return'} of the card payment “${leg.merchant || 'Transfer'}” of ${formatShortDate(leg.date)} (${formatCents(st.paymentCents, cur)}), ${o.note}.`, `${o.amountCents === st.paymentCents ? 'Devolución' : 'Devolución parcial'} del pago de tarjeta “${leg.merchant || 'Transferencia'}” del ${formatShortDate(leg.date)} (${formatCents(st.paymentCents, cur)}), ${o.note}.`);
  const base = { date: o.date, kind: 'transfer' as const, categoryId: null, notes, transferGroupId: groupId, returnOf: leg.transferGroupId, createdAt: ctx.now, updatedAt: ctx.now, merchant: o.merchant?.trim() || tr('Returned payment', 'Pago devuelto') };
  const here: Transaction = { ...base, id: ctx.newId('tx'), accountId: o.accountId, amountCents: sign * o.amountCents, status: o.status, provenance: o.provenance };
  const there: Transaction = { ...base, id: ctx.newId('tx'), accountId: partner.accountId, amountCents: -sign * o.amountCents, status: 'pending', provenance: { source: 'manual' } };
  const issues = validateTransferPair([here, there], ctx.data.accounts);
  if (issues.length) throw new CommandError(issues.map((i) => ({ ...i, message: `${w}${i.message}` })));
  return { here, there };
}

/**
 * Phase 4A.5.18: record that money coming into an account (typed in by hand, or an existing income/refund being
 * corrected) is a return, full or partial, of a card payment. The same accounting as a return confirmed in the import
 * review. `replaceTxId`: an existing transaction that is really this return; it is replaced (its date, status, import
 * provenance and statement link carry over, so re-importing its statement still recognises the row). Undo through the
 * store's undo.
 */
export interface PaymentReturnInput { paymentLegId: ID; accountId: ID; amountCents: Cents; date: ISODate; status?: TxStatus; merchant?: string; replaceTxId?: ID; /** Phase 4A.7: where it was entered (Capture); manual by default. */ provenance?: Provenance }

export function recordPaymentReturn(ctx: Ctx, input: PaymentReturnInput): { ops: Op[]; txs: Transaction[] } {
  const leg = ctx.data.transactions.find((t) => t.id === input.paymentLegId) ?? fail(tr('That card payment no longer exists.', 'Ese pago de tarjeta ya no existe.'), 'return');
  const old = input.replaceTxId ? ctx.data.transactions.find((t) => t.id === input.replaceTxId) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.')) : undefined;
  if (old) {
    if (old.accountId !== input.accountId || old.transferGroupId || old.kind === 'adjustment' || Math.sign(old.amountCents) !== -Math.sign(leg.amountCents)) fail(tr('Only money coming back into the account the payment was made from can be a return.', 'Solo el dinero que regresa a la cuenta desde la que se hizo el pago puede ser una devolución.'), 'return');
    if (Math.abs(old.amountCents) !== input.amountCents) fail(tr('The amount must stay the same when you mark this as a returned payment.', 'El monto debe ser el mismo cuando marcas esto como pago devuelto.'), 'amount');
  }
  const r = buildPaymentReturn(ctx, {
    leg, accountId: input.accountId, amountCents: input.amountCents, date: old?.date ?? input.date, status: old?.status ?? input.status ?? 'confirmed',
    provenance: old ? { ...old.provenance } : input.provenance ?? { source: 'manual' }, note: old ? tr('confirmed by correcting the transaction', 'confirmado al corregir el movimiento') : input.provenance?.source === 'capture' ? tr('entered with Clarity Capture', 'ingresado con Clarity Capture') : tr('entered by hand', 'ingresado a mano'), ...(input.merchant ?? old?.merchant ? { merchant: input.merchant ?? old?.merchant } : {}),
  });
  if (old?.statementMatch) r.here.statementMatch = old.statementMatch;
  if (old?.postedDate) r.here.postedDate = old.postedDate;
  if (old) Object.assign(r.here, inclusionFor(ctx, input.accountId, r.here.date, r.here.status, old.includedInBalance, old));
  const ops: Op[] = [...(old ? [{ t: 'del' as const, table: 'transactions' as const, id: old.id }] : []), { t: 'put', table: 'transactions', value: r.here }, { t: 'put', table: 'transactions', value: r.there }, ...bumpBackupCounter(ctx, old ? 1 : 2)];
  return { ops, txs: [r.here, r.there] };
}

/**
 * Phase 4A.5.18: for an amount of money coming in that the user is entering (or editing), the card payments it could
 * be a return of: the same rules as the import review (findReturnCandidates). `all`: every possibility (any age,
 * partial), for the user's own "it's a returned card payment" choice; otherwise only credible suggestions.
 */
export function returnOptionsForEntry(data: WorkspaceData, e: { kind: TxKind; accountId: ID; amountCents: Cents | null; date: ISODate; merchant: string; excludeTxId?: ID }, all = false): MatchCandidate[] {
  if ((e.kind !== 'income' && e.kind !== 'refund') || !e.amountCents || e.amountCents <= 0) return [];
  const account = data.accounts.find((a) => a.id === e.accountId);
  if (!account || account.type === 'credit_card') return [];
  return findReturnCandidates({ date: e.date, amountCents: e.amountCents, rawDescription: e.merchant, merchant: e.merchant }, account, data.transactions, data.accounts, { all });
}

/**
 * Phase 4A.5.18: correct a pending item dated before its account was added that had in fact already posted then
 * (so the balance the user entered already includes it). Marks it posted with no later posting date, so it is history
 * (in the opening balance) and stops counting. The user's own decision; nothing is changed automatically.
 */
export function markPostedBeforeOpening(ctx: Ctx, id: ID): Op[] {
  const t = ctx.data.transactions.find((x) => x.id === id) ?? fail(tr('Transaction not found.', 'No se encontró el movimiento.'));
  const a = ctx.data.accounts.find((x) => x.id === t.accountId) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  if (t.status !== 'pending' || t.date >= a.openingDate) fail(tr(`Only a pending transaction dated before ${a.name} was added (${formatShortDate(a.openingDate)}) can be marked as already in its opening balance.`, `Solo un movimiento pendiente con fecha anterior a cuando se agregó ${a.name} (${formatShortDate(a.openingDate)}) se puede marcar como ya incluido en su saldo inicial.`), 'status');
  const v: Transaction = { ...t, status: 'confirmed', updatedAt: ctx.now };
  delete v.postedDate;
  return [{ t: 'put', table: 'transactions', value: v }];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Phase 4A.5.14: what an import did, in words (the done screen and the import history). New transactions, existing
 * ones linked (and how many of those it marked posted), confirmed transfer fees, and transfers still awaiting the
 * other bank are reported separately: linking is never called importing.
 */
export function describeImportResult(batch: ImportBatch): string {
  const k = batch.counts;
  if (getLocale() === 'es') {
    const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const es = [`${pl(k.imported, 'movimiento nuevo importado', 'movimientos nuevos importados')}`];
    if (k.matched) es.push(`${pl(k.matched, 'movimiento existente vinculado', 'movimientos existentes vinculados')}${k.markedPosted ? ` (${k.markedPosted} marcados como procesados)` : ''}`);
    if (k.fees) es.push(`${pl(k.fees, 'comisión de transferencia registrada', 'comisiones de transferencia registradas')}`);
    if (k.awaiting) es.push(`${pl(k.awaiting, 'transferencia pendiente del otro banco', 'transferencias pendientes del otro banco')}`);
    if (k.returns) es.push(`${pl(k.returns, 'pago de tarjeta devuelto registrado', 'pagos de tarjeta devueltos registrados')}`);
    return es.join(' · ');
  }
  const parts = [`${plural(k.imported, 'new transaction')} imported`];
  if (k.matched) parts.push(`${plural(k.matched, 'existing transaction')} linked${k.markedPosted ? ` (${k.markedPosted} marked posted)` : ''}`);
  if (k.fees) parts.push(`${plural(k.fees, 'transfer fee')} recorded`);
  if (k.awaiting) parts.push(`${plural(k.awaiting, 'transfer')} awaiting the other bank`);
  if (k.returns) parts.push(`${plural(k.returns, 'returned card payment')} recorded`);
  return parts.join(' · ');
}

/**
 * Phase 4A.5.12: what undoing an import will do, in words, so the screens can say exactly what was reverted.
 * Phase 4A.5.14: per leg; the other side of a transfer is never changed by undo, and that is said.
 */
export function describeImportUndo(data: WorkspaceData, batchId: ID): string {
  const created = data.transactions.filter((t) => t.provenance.importBatchId === batchId);
  const fees = created.filter((t) => t.transferFeeOf);
  const removed = created.filter((t) => !t.transferFeeOf && !(t.transferGroupId && t.amountCents > 0 && created.some((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id))).length;
  const restored = data.transactions.filter((t) => t.statementMatch?.importBatchId === batchId);
  const acct = (id: ID) => data.accounts.find((a) => a.id === id)?.name ?? tr('another account', 'otra cuenta');
  if (getLocale() === 'es') return describeImportUndoEs(data, created, fees, removed, restored, acct);
  const parts = [`Removed ${plural(removed, 'imported transaction')}`];
  // Phase 4A.5.17: a recorded return removed: the card payment counts as on its way (or posted) again
  const returnsRemoved = created.filter((t) => t.returnOf && t.amountCents > 0).length;
  if (returnsRemoved) parts.push(`${returnsRemoved === 1 ? 'the returned card payment is' : `${returnsRemoved} returned card payments are`} no longer recorded, so ${returnsRemoved === 1 ? 'that payment counts' : 'those payments count'} as paying the card again`);
  for (const t of restored) {
    const sm = t.statementMatch!;
    parts.push(`“${t.merchant || t.kind}” in ${acct(t.accountId)} is ${sm.setStatus ?? sm.previousStatus === 'pending' ? 'pending again' : 'still posted'} and no longer linked to the statement`);
    if (sm.fee) {
      const fee = fees.find((f) => f.id === sm.fee!.feeTxId) ?? data.transactions.find((f) => f.id === sm.fee!.feeTxId);
      const cur = data.accounts.find((a) => a.id === t.accountId)?.currency ?? data.settings.baseCurrency;
      parts.push(`the ${fee ? formatCents(-fee.amountCents, cur) : ''} transfer fee is removed${sm.fee.previousPrincipalCents !== null ? ` and the transfer is ${formatCents(sm.fee.previousPrincipalCents, cur)} again` : ''}`.replace('the  transfer', 'the transfer'));
    }
    if (t.transferGroupId) {
      const other = data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id);
      if (other) parts.push(`the other side in ${acct(other.accountId)} is unchanged (${other.status === 'pending' ? 'pending' : 'posted'})`);
    }
  }
  return `Import undone. ${parts.join('; ')}.`;
}

/**
 * Phase 4A.5.14: why undoing this import would be unsafe now, or null. Undo never reverses something a later import
 * built on (a transaction this import created that a later statement row is linked to), and never restores a transfer
 * amount the user edited after confirming a fee.
 */
export function importUndoProblem(data: WorkspaceData, batchId: ID): string | null {
  const batches = (id: ID) => data.importBatches.find((b) => b.id === id);
  for (const t of data.transactions) {
    if (t.provenance.importBatchId === batchId && t.statementMatch && t.statementMatch.importBatchId !== batchId) {
      const later = batches(t.statementMatch.importBatchId);
      return tr(`“${t.merchant || t.kind}” was added by this import and is now linked to a row of a later import${later ? ` (${later.fileName})` : ''}. Undo that import first.`, `“${t.merchant || t.kind}” se agregó con esta importación y ahora está vinculado a una fila de una importación posterior${later ? ` (${later.fileName})` : ''}. Deshaz esa importación primero.`);
    }
  }
  // Phase 4A.7: a card payment this import added that has a return recorded since (by hand, Capture or a later
  // import): undoing would leave the return describing money coming back from a payment that no longer exists.
  const created = new Set(data.transactions.filter((t) => t.provenance.importBatchId === batchId && t.transferGroupId).map((t) => t.transferGroupId!));
  for (const g of created) {
    const dependents = paymentReturns(data, g).filter((r) => !created.has(r.transferGroupId!));
    if (!dependents.length) continue;
    const pay = data.transactions.find((t) => t.transferGroupId === g && t.amountCents < 0) ?? data.transactions.find((t) => t.transferGroupId === g)!;
    return tr(`the card payment “${pay.merchant || 'Transfer'}” (${formatShortDate(pay.date)}) was added by this import and has ${dependents.length === 1 ? 'a return' : `${dependents.length} returns`} recorded against it: ${dependents.map((r) => returnLabel(data, r)).join('; ')}. ${resolveReturnsHint(data, dependents)} Nothing was changed.`, `el pago de tarjeta “${pay.merchant || 'Transferencia'}” (${formatShortDate(pay.date)}) se agregó con esta importación y tiene ${dependents.length === 1 ? 'una devolución registrada' : `${dependents.length} devoluciones registradas`} contra él: ${dependents.map((r) => returnLabel(data, r)).join('; ')}. ${resolveReturnsHint(data, dependents)} No se cambió nada.`);
  }
  for (const t of data.transactions) {
    const fee = t.statementMatch?.importBatchId === batchId ? t.statementMatch.fee : undefined;
    if (!fee || fee.previousPrincipalCents === null) continue;
    const legs = data.transactions.filter((x) => x.transferGroupId === t.transferGroupId);
    if (legs.some((l) => Math.abs(l.amountCents) !== Math.abs(t.statementMatch!.amountCents ?? t.amountCents))) {
      return tr(`The transfer “${t.merchant || 'Transfer'}” was edited after this import confirmed its fee, so undo can't restore its original amount safely. Edit the transfer and the fee instead.`, `La transferencia “${t.merchant || 'Transferencia'}” se editó después de que esta importación confirmara su comisión, así que deshacer no puede restaurar su monto original con seguridad. Edita la transferencia y la comisión.`);
    }
  }
  return null;
}

/**
 * Remove every transaction created by this import (including transfer legs, fees and the adjustment) and undo its
 * links. Phase 4A.5.14: per leg: a linked leg goes back to the status it had before THIS import (only if this import
 * changed it) and its link is removed; the other leg of a transfer, links made by other imports and later edits are
 * left as they are. Refused (nothing changed) when that would be unsafe; see importUndoProblem.
 */
export function undoImportBatch(ctx: Ctx, batchId: ID): Op[] {
  const batch = ctx.data.importBatches.find((b) => b.id === batchId) ?? fail(tr('Import not found.', 'No se encontró la importación.'));
  if (batch.undoneAt) fail(tr('This import was already undone.', 'Esta importación ya se deshizo.'));
  const problem = importUndoProblem(ctx.data, batchId);
  if (problem) fail(tr(`This import can't be undone: ${problem}`, `Esta importación no se puede deshacer: ${problem}`), 'undo');
  const ops: Op[] = [];
  const deleted = new Set<ID>();
  const groups = new Set<string>();
  for (const t of ctx.data.transactions) {
    if (t.provenance.importBatchId === batchId) {
      deleted.add(t.id);
      if (t.transferGroupId) groups.add(t.transferGroupId);
    }
  }
  for (const t of ctx.data.transactions) {
    if (t.transferGroupId && groups.has(t.transferGroupId)) deleted.add(t.id);
    if (t.transferFeeOf && groups.has(t.transferFeeOf)) deleted.add(t.id);
  }
  const puts = new Map<ID, Transaction>();
  const cur = (id: ID) => puts.get(id) ?? ctx.data.transactions.find((x) => x.id === id);
  for (const t of ctx.data.transactions) {
    const sm = t.statementMatch;
    if (sm?.importBatchId !== batchId || deleted.has(t.id)) continue;
    const restored: Transaction = { ...cur(t.id)!, updatedAt: ctx.now };
    delete restored.statementMatch;
    // only what THIS import changed: older links (Phase 4A.5.10/12) have no setStatus, so previousStatus decides
    if (sm.setStatus ?? sm.previousStatus === 'pending') {
      restored.status = 'pending';
      if (sm.previousPostedDate) restored.postedDate = sm.previousPostedDate; else delete restored.postedDate;
    }
    puts.set(t.id, restored);
    if (sm.postedFeeTxId) {
      const f = cur(sm.postedFeeTxId);
      if (f && !deleted.has(f.id)) { const rf: Transaction = { ...f, status: 'pending', updatedAt: ctx.now }; delete rf.postedDate; puts.set(rf.id, rf); }
    }
    if (sm.fee) {
      deleted.add(sm.fee.feeTxId);
      if (sm.fee.previousPrincipalCents !== null) {
        const p = sm.fee.previousPrincipalCents;
        for (const l of ctx.data.transactions.filter((x) => x.transferGroupId === t.transferGroupId)) {
          const base = { ...cur(l.id)!, updatedAt: ctx.now };
          base.amountCents = l.amountCents < 0 ? -p : p;
          puts.set(l.id, base);
        }
      }
    }
  }
  for (const id of deleted) ops.push({ t: 'del', table: 'transactions', id });
  for (const t of puts.values()) if (!deleted.has(t.id)) ops.push({ t: 'put', table: 'transactions', value: t });
  ops.push({ t: 'put', table: 'importBatches', value: { ...batch, undoneAt: ctx.now, updatedAt: ctx.now } });
  return ops;
}

/**
 * Phase 4A.5.14: where a transfer leg is in its settlement, in words, or null when nothing needs saying (both posted,
 * or not a transfer). Each leg settles on its own; one side posting never means the other bank has posted.
 */
export function transferSettlement(tx: Transaction, transactions: readonly Transaction[], accounts: readonly Account[]): string | null {
  if (!tx.transferGroupId) return null;
  const other = transactions.find((t) => t.transferGroupId === tx.transferGroupId && t.id !== tx.id);
  if (!other) return null;
  const [send, recv] = tx.amountCents < 0 ? [tx, other] : [other, tx];
  const name = (id: ID) => accounts.find((a) => a.id === id)?.name ?? tr('the other account', 'la otra cuenta');
  // Phase 4A.5.17: a returned card payment, and the return itself
  if (tx.returnOf) return tr('Returned card payment', 'Pago de tarjeta devuelto');
  if (transactions.some((t) => t.returnOf === tx.transferGroupId)) return tr('Payment returned', 'Pago devuelto');
  if (send.status !== 'pending' && recv.status !== 'pending') return null;
  if (send.status === 'pending' && recv.status === 'pending') return tr('Not posted by either bank yet', 'Ningún banco lo ha procesado todavía');
  // Phase 4A.5.17: a card isn't deposited into; its issuer posts the payment
  const toCard = accounts.find((a) => a.id === recv.accountId)?.type === 'credit_card';
  if (recv.status === 'pending' && toCard) return tx === send ? tr(`Sent · awaiting posting by ${name(recv.accountId)}`, `Enviado · pendiente de procesar en ${name(recv.accountId)}`) : tr(`Sent from ${name(send.accountId)} · awaiting posting by ${name(recv.accountId)}`, `Enviado desde ${name(send.accountId)} · pendiente de procesar en ${name(recv.accountId)}`);
  if (recv.status === 'pending') return tx === send ? tr(`Sent · awaiting deposit in ${name(recv.accountId)}`, `Enviado · pendiente de depósito en ${name(recv.accountId)}`) : tr(`Sent from ${name(send.accountId)} · awaiting deposit`, `Enviado desde ${name(send.accountId)} · pendiente de depósito`);
  return tx === recv ? tr(`Received · not yet posted by ${name(send.accountId)}`, `Recibido · ${name(send.accountId)} aún no lo procesa`) : tr(`Received in ${name(recv.accountId)} · not yet posted here`, `Recibido en ${name(recv.accountId)} · aún no procesado aquí`);
}

// ───────────────────────── onboarding ─────────────────────────

export interface OnboardingInput {
  checkingName?: string;
  checkingBalanceCents: Cents;
  pay?: {
    schedule: Schedule;
    /** null = "It varies" / skipped */
    amountCents: Cents | null;
  };
  /** Several paychecks into the same account (for example a shared account with a partner). Created after `pay`. */
  pays?: { name: string; schedule: Schedule; amountCents: Cents | null }[];
  bill?: { name: string; amountCents: Cents; date: ISODate; monthly: boolean };
  currency?: string;
}

export function onboard(ctx: Ctx, input: OnboardingInput): Op[] {
  let data = ctx.data;
  const ops: Op[] = [];
  const step = (r: Op[]) => {
    ops.push(...r);
    data = applyLocal(data, r);
  };
  const c = () => ({ ...ctx, data });
  if (data.categories.length === 0) step(seedCategories(c()));
  if (input.currency) step(updateSettings(c(), { baseCurrency: input.currency }));
  const { ops: aOps, account } = createAccount(c(), { name: input.checkingName ?? tr('Checking', 'Cuenta de cheques'), type: 'checking', currentBalanceCents: input.checkingBalanceCents });
  step(aOps);
  if (input.pay) {
    const { ops: pOps } = createRecurring(c(), {
      name: 'Paycheck', kind: 'income', accountId: account.id, categoryId: 'cat_paycheck', schedule: input.pay.schedule,
      amount: input.pay.amountCents === null ? { type: 'unknown' } : { type: 'fixed', cents: input.pay.amountCents },
    });
    step(pOps);
  }
  for (const p of input.pays ?? []) {
    const { ops: pOps } = createRecurring(c(), {
      name: p.name.trim() || tr('Paycheck', 'Sueldo'), kind: 'income', accountId: account.id, categoryId: 'cat_paycheck', schedule: p.schedule,
      amount: p.amountCents === null ? { type: 'unknown' } : { type: 'fixed', cents: p.amountCents },
    });
    step(pOps);
  }
  if (input.bill) {
    const { ops: bOps } = createRecurring(c(), {
      name: input.bill.name, kind: 'bill', accountId: account.id, categoryId: null,
      schedule: input.bill.monthly
        ? { freq: 'monthly', interval: 1, day: Number(input.bill.date.slice(8, 10)), anchor: input.bill.date }
        : { freq: 'once', date: input.bill.date },
      amount: { type: 'fixed', cents: input.bill.amountCents },
    });
    step(bOps);
  }
  step(updateSettings(c(), { onboardingComplete: true }));
  return ops;
}


export const todayFrom = (d: Date) => localISODate(d);

/** Spanish (es-419) wording of describeImportUndo; same facts, same order. */
function describeImportUndoEs(data: WorkspaceData, created: Transaction[], fees: Transaction[], removed: number, restored: Transaction[], acct: (id: ID) => string): string {
  const parts = [`Se ${removed === 1 ? 'eliminó 1 movimiento importado' : `eliminaron ${removed} movimientos importados`}`];
  const returnsRemoved = created.filter((t) => t.returnOf && t.amountCents > 0).length;
  if (returnsRemoved) parts.push(returnsRemoved === 1 ? 'el pago de tarjeta devuelto ya no está registrado, así que ese pago vuelve a contar como pago de la tarjeta' : `${returnsRemoved} pagos de tarjeta devueltos ya no están registrados, así que esos pagos vuelven a contar como pagos de la tarjeta`);
  for (const t of restored) {
    const sm = t.statementMatch!;
    parts.push(`“${t.merchant || t.kind}” en ${acct(t.accountId)} ${sm.setStatus ?? sm.previousStatus === 'pending' ? 'vuelve a estar pendiente' : 'sigue procesado'} y ya no está vinculado al estado de cuenta`);
    if (sm.fee) {
      const fee = fees.find((f) => f.id === sm.fee!.feeTxId) ?? data.transactions.find((f) => f.id === sm.fee!.feeTxId);
      const cur = data.accounts.find((a) => a.id === t.accountId)?.currency ?? data.settings.baseCurrency;
      parts.push(`se elimina la comisión de transferencia${fee ? ` de ${formatCents(-fee.amountCents, cur)}` : ''}${sm.fee.previousPrincipalCents !== null ? ` y la transferencia vuelve a ser de ${formatCents(sm.fee.previousPrincipalCents, cur)}` : ''}`);
    }
    if (t.transferGroupId) {
      const other = data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id);
      if (other) parts.push(`el otro lado en ${acct(other.accountId)} no cambia (${other.status === 'pending' ? 'pendiente' : 'procesado'})`);
    }
  }
  return `Importación deshecha. ${parts.join('; ')}.`;
}
