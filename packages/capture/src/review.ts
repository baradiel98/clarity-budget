import { normalizeDescription, similarity, type Occurrence, type OccurrenceSuggestion } from '@clarity/engine';
import { occurrenceSuggestionFor } from '@clarity/data';
import { merchantProblem, diffDays, formatCents, formatShortDate, isValidISO, type Cents, type Transaction, tr, onLocale } from '@clarity/shared';
import { findReturnCandidates, type MatchCandidate } from '@clarity/import';
import type { CaptureContext, CaptureDraft, Issue, IssueCode } from './types';

/**
 * Phase 4A.7: the card payments money coming in (an income or refund draft) could be a return of, by the same rules
 * as the Add form and the import review (findReturnCandidates). `all`: every possibility (the user's own "it's a
 * returned card payment" choice); otherwise only the credible suggestions, which require a decision.
 */
export function draftReturnOptions(d: CaptureDraft, ctx: CaptureContext, all = false): MatchCandidate[] {
  if ((d.kind !== 'income' && d.kind !== 'refund') || d.amountCents === null || d.amountCents <= 0 || !d.date || !isValidISO(d.date)) return [];
  const account = ctx.accounts.find((a) => a.id === d.accountId && !a.archived);
  if (!account || account.type === 'credit_card') return [];
  return findReturnCandidates({ date: d.date, amountCents: d.amountCents, rawDescription: d.merchant || d.sourceText, merchant: d.merchant }, account, ctx.transactions, ctx.accounts, { all });
}

/** Phase 4A.7: the payment leg this draft was confirmed as a return of, if that choice is still possible. */
export function chosenReturnOf(d: CaptureDraft, ctx: CaptureContext): MatchCandidate | null {
  if (!d.returnChoice || d.returnChoice === 'separate') return null;
  return draftReturnOptions(d, ctx, true).find((m) => m.txId === d.returnChoice) ?? null;
}

/**
 * Phase 9A: the scheduled payment this draft most likely records (the Add form's rule, shared: occurrenceSuggestionFor),
 * or null. None for a refund, a returned card payment, or before the amount, date and account are known.
 */
export function draftOccurrenceSuggestion(d: CaptureDraft, ctx: CaptureContext): OccurrenceSuggestion | null {
  if (!ctx.recurring || d.kind === 'refund' || d.amountCents === null || !(d.amountCents > 0) || !d.date || !isValidISO(d.date) || !d.accountId) return null;
  if (d.returnChoice && d.returnChoice !== 'separate') return null;
  return occurrenceSuggestionFor({ recurring: ctx.recurring, exceptions: ctx.exceptions ?? [], transactions: ctx.transactions }, ctx.today, { kind: d.kind, accountId: d.accountId, date: d.date, amountCents: d.amountCents, merchant: d.merchant || d.sourceText, toAccountId: d.toAccountId });
}

/**
 * Phase 9A: what the draft will link to when saved: the user's choice, or (not decided) a STRONG suggestion; a weak one
 * is never linked unless the user ticks it. `stale`: the user chose an occurrence that isn't the suggestion any more
 * (the schedule or the draft changed), so nothing is linked until they choose again.
 */
export function draftOccurrenceLink(d: CaptureDraft, ctx: CaptureContext): { occurrence: Occurrence | null; suggestion: OccurrenceSuggestion | null; stale: boolean } {
  const suggestion = draftOccurrenceSuggestion(d, ctx);
  const choice = d.occurrenceChoice ?? (suggestion?.strong ? suggestion.occurrence.key : 'none');
  if (!choice || choice === 'none') return { occurrence: null, suggestion, stale: false };
  if (suggestion && suggestion.occurrence.key === choice) return { occurrence: suggestion.occurrence, suggestion, stale: false };
  return { occurrence: null, suggestion, stale: true };
}

/** Phase 9A: the link's sentence, worded as in the Add form. */
export const captureOccurrenceText = (o: Pick<Occurrence, 'kind' | 'name' | 'date'>, dateText: string) =>
  tr(`This ${o.kind === 'income' ? 'is' : 'pays'} ${o.name} ${o.kind === 'income' ? 'expected' : 'due'} ${dateText}, so it won’t be counted again in your forecast.`, `${o.kind === 'income' ? 'Esto es' : 'Esto paga'} ${o.name}, ${o.kind === 'income' ? 'esperado' : 'que vence'} el ${dateText}, así que no se volverá a contar en tu pronóstico.`);
const CAPTURE_OCCURRENCE_CLEAR__ = () => (tr('Don’t link', 'No vincular'));
export let CAPTURE_OCCURRENCE_CLEAR = CAPTURE_OCCURRENCE_CLEAR__();

/**
 * Deterministic review rules. Recomputed after every edit. A draft can be approved only when it has
 * no blocking issue left (fixed, or confirmed where confirming is allowed).
 */
export function reviewDraft(d: CaptureDraft, ctx: CaptureContext): Issue[] {
  const out: Issue[] = [];
  const ack = (c: IssueCode) => d.acknowledged.includes(c);
  const add = (code: IssueCode, field: Issue['field'], message: string, blocking: boolean, confirmable = false) => {
    if (confirmable && ack(code)) return;
    out.push({ code, field, message, blocking, confirmable });
  };
  const cur = (c: Cents) => formatCents(c, ctx.currency);
  const acct = (id: string | null) => ctx.accounts.find((a) => a.id === id && !a.archived) ?? null;

  // Amount and currency
  if (d.amountCents === null || !Number.isSafeInteger(d.amountCents) || d.amountCents <= 0) add('amount_missing', 'amount', tr('Enter the amount.', 'Ingresa el monto.'), true);
  else if (d.approximate) add('amount_approx', 'amount', tr(`You said about ${cur(d.amountCents)}. Enter the exact amount, or confirm it.`, `Dijiste alrededor de ${cur(d.amountCents)}. Ingresa el monto exacto o confírmalo.`), true, true);
  if (d.currency !== ctx.currency) add('currency_other', 'currency', tr(`This was written in ${d.currency}. Clarity tracks ${ctx.currency} only: enter the amount in ${ctx.currency}.`, `Esto se escribió en ${d.currency}. Clarity solo registra ${ctx.currency}: ingresa el monto en ${ctx.currency}.`), true);

  // Date
  if (!d.date || !isValidISO(d.date)) add('date_missing', 'date', d.dateText ? tr(`“${d.dateText}” isn't a specific day. Choose the date.`, `“${d.dateText}” no es un día específico. Elige la fecha.`) : tr('Choose the date.', 'Elige la fecha.'), true);
  else {
    if (d.dateSource === 'none') add('date_assumed', 'date', tr('No date was mentioned, so today is filled in. Confirm or change it.', 'No se mencionó una fecha, así que se puso la de hoy. Confírmala o cámbiala.'), true, true);
    if (d.dateSource === 'later') add('date_assumed', 'date', tr(`The date comes from later in your sentence (“${d.dateText}”). Confirm or change it.`, `La fecha viene de más adelante en tu frase (“${d.dateText}”). Confírmala o cámbiala.`), true, true);
    if (d.dateAmbiguous) add('date_ambiguous', 'date', tr(`“${d.dateText}” could be read two ways. It is set to ${formatShortDate(d.date)}: confirm or change it.`, `“${d.dateText}” se puede leer de dos formas. Quedó como ${formatShortDate(d.date)}: confírmala o cámbiala.`), true, true);
    if (d.date > ctx.today) add('date_future', 'date', tr('This date is in the future, so it will count as planned until then.', 'Esta fecha es futura, así que contará como planeado hasta entonces.'), false);
  }

  // What it was
  if (d.kindUnclear) add('kind_unclear', 'kind', tr('It isn’t clear what this was. Check the type and add what it was for.', 'No está claro qué fue esto. Revisa el tipo y agrega para qué fue.'), true, true);
  if (d.kind !== 'transfer') {
    const long = merchantProblem(d.merchant);
    if (long) add('merchant_long', 'merchant', long, true);
    if (!d.merchant.trim()) add('merchant_missing', 'merchant', d.kind === 'income' ? tr('Add who paid you or what it was.', 'Agrega quién te pagó o qué fue.') : tr('Add the merchant or what it was for.', 'Agrega el comercio o para qué fue.'), d.kind !== 'income');
    else if (d.merchantSource === 'description') add('merchant_description', 'merchant', tr(`No merchant was named; “${d.merchant}” is used as the description.`, `No se nombró un comercio; se usa “${d.merchant}” como descripción.`), false);
  }

  // Category
  if (d.kind === 'expense' && d.splits.length === 0 && !d.categoryId) {
    if (d.categoryWords) add('category_unknown_words', 'category', tr(`None of your categories matches “${d.categoryWords}”. Choose one, or leave it uncategorized.`, `Ninguna de tus categorías coincide con “${d.categoryWords}”. Elige una o déjalo sin categoría.`), false);
    else add('category_missing', 'category', tr('No category was suggested. Choose one, or leave it uncategorized.', 'No se sugirió una categoría. Elige una o déjalo sin categoría.'), false);
  }

  // Splits
  if (d.splits.length > 0) {
    const sum = d.splits.reduce((a, s) => a + s.amountCents, 0);
    // Phase 62 (review M9): a part's amount can be corrected; one that can't be read is 0 and blocks by itself
    const unread = d.splits.flatMap((s, i) => (s.amountCents > 0 ? [] : [`“${s.label || tr(`Part ${i + 1}`, `Parte ${i + 1}`)}”`]));
    if (unread.length) add('split_amount_missing', 'splits', tr(`Enter an amount greater than zero for ${unread.join(', ')}.`, `Escribe un monto mayor que cero para ${unread.join(', ')}.`), true);
    else if (d.amountCents !== null && sum !== d.amountCents) add('splits_mismatch', 'splits', tr(`The parts add up to ${cur(sum)}, but the total is ${cur(d.amountCents)}. Fix a part or the total.`, `Las partes suman ${cur(sum)}, pero el total es ${cur(d.amountCents)}. Corrige una parte o el total.`), true);
    const missing = d.splits.filter((s) => !s.categoryId);
    if (missing.length) add('split_category_missing', 'splits', tr(`Choose a category for ${missing.map((s) => `“${s.label || cur(s.amountCents)}”`).join(', ')}.`, `Elige una categoría para ${missing.map((s) => `“${s.label || cur(s.amountCents)}”`).join(', ')}.`), true);
  }

  // Accounts
  if (d.accountWords && (!d.accountId || d.accountSource !== 'words')) add('account_unknown', 'account', tr(`You mentioned “${d.accountWords}”, but none of your accounts has that name. Choose the account.`, `Mencionaste “${d.accountWords}”, pero ninguna de tus cuentas tiene ese nombre. Elige la cuenta.`), true, true);
  if (!acct(d.accountId)) add('account_missing', 'account', d.kind === 'transfer' ? tr('Choose the account the money came from.', 'Elige la cuenta de la que salió el dinero.') : tr('Choose the account.', 'Elige la cuenta.'), true);
  else {
    // Only worth saying when there is a real choice of account.
    if (d.accountSource === 'default' && !d.accountWords && ctx.accounts.filter((a) => !a.archived).length > 1) add('account_default', 'account', tr(`No account was mentioned, so ${acct(d.accountId)!.name} is used.`, `No se mencionó una cuenta, así que se usa ${acct(d.accountId)!.name}.`), false);
    const a = acct(d.accountId)!;
    if (d.date && d.date < a.openingDate) add('before_tracking', 'date', tr(`This is before ${a.name} was added to Clarity (${formatShortDate(a.openingDate)}). It is kept as history and does not change that account's balance, which already includes it.`, `Esto es anterior a cuando se agregó ${a.name} a Clarity (${formatShortDate(a.openingDate)}). Se guarda como historial y no cambia el saldo de esa cuenta, que ya lo incluye.`), false);
  }
  if (d.kind === 'transfer') {
    if (!acct(d.toAccountId)) {
      const what = d.role === 'card_payment' ? tr('the credit card you paid', 'la tarjeta de crédito que pagaste') : d.role === 'savings' ? tr('the savings account', 'la cuenta de ahorro') : tr('the account the money went to', 'la cuenta a la que fue el dinero');
      add('to_account_missing', 'toAccount', d.toAccountWords ? tr(`You mentioned “${d.toAccountWords}”, but there is no matching account. Choose ${what}, or add that account in Settings first.`, `Mencionaste “${d.toAccountWords}”, pero no hay una cuenta que coincida. Elige ${what} o primero agrega esa cuenta en Ajustes.`) : tr(`Choose ${what}.`, `Elige ${what}.`), true);
    } else if (d.toAccountId === d.accountId) add('same_account', 'toAccount', tr('Choose two different accounts.', 'Elige dos cuentas distintas.'), true);
  }

  // Phase 4A.7: money coming in that could be a returned card payment needs the user's decision (never automatic)
  if (d.kind === 'income' || d.kind === 'refund') {
    if (d.returnChoice && d.returnChoice !== 'separate') {
      if (!chosenReturnOf(d, ctx)) add('return_unavailable', 'return', tr('The card payment you chose can’t take this return any more (it was changed, removed or already returned, or the amount, date or account changed). Choose again.', 'El pago de tarjeta que elegiste ya no puede recibir esta devolución (se modificó, se quitó o ya se devolvió, o cambió el monto, la fecha o la cuenta). Elige de nuevo.'), true);
    } else if (d.returnChoice !== 'separate' && draftReturnOptions(d, ctx).length > 0) {
      add('possible_return', 'return', tr('This could be a card payment coming back to you (returned or reversed). Choose below whether it is, or that it’s separate income. Not sure? Leave this draft; nothing is saved until you choose.', 'Esto podría ser un pago de tarjeta que te regresa (devuelto o revertido). Elige abajo si lo es o si es un ingreso aparte. ¿No estás seguro? Deja este borrador; no se guarda nada hasta que elijas.'), true);
    }
  }

  // Phase 9A: a scheduled payment chosen earlier that this draft can no longer record
  if (draftOccurrenceLink(d, ctx).stale) add('occurrence_unavailable', 'occurrence', tr('The scheduled payment you chose can’t be linked any more (it was changed, skipped or already recorded, or this draft changed so it no longer fits). Choose again.', 'El pago programado que elegiste ya no se puede vincular (se modificó, se omitió o ya se registró, o este borrador cambió y ya no coincide). Elige de nuevo.'), true);

  // Possible duplicate of a saved transaction
  const dup = d.kind !== 'transfer' && !chosenReturnOf(d, ctx) ? possibleDuplicate(d, ctx.transactions) : null;
  if (dup) add('duplicate', 'amount', tr(`Looks like “${dup.merchant || 'a transaction'}” for ${cur(Math.abs(dup.amountCents))} on ${formatShortDate(dup.date)}, already saved. Keep this only if it is a separate purchase.`, `Parece “${dup.merchant || 'un movimiento'}” por ${cur(Math.abs(dup.amountCents))} el ${formatShortDate(dup.date)}, ya guardado. Consérvalo solo si es una compra aparte.`), true, true);

  return out;
}

const signed = (d: CaptureDraft): Cents | null => (d.amountCents === null ? null : d.kind === 'expense' ? -d.amountCents : d.amountCents);

/** Same account, same signed amount, within a day, and the same or a very similar merchant. */
export function possibleDuplicate(d: CaptureDraft, transactions: readonly Transaction[]): Transaction | null {
  const amt = signed(d);
  if (amt === null || !d.date || !d.accountId) return null;
  const m = normalizeDescription(d.merchant);
  return (
    transactions.find(
      (t) => t.accountId === d.accountId && t.amountCents === amt && Math.abs(diffDays(t.date, d.date!)) <= 1 && (normalizeDescription(t.merchant) === m || (m.length > 2 && similarity(normalizeDescription(t.merchant), m) >= 0.7)),
    ) ?? null
  );
}

export const isReady = (d: CaptureDraft, ctx: CaptureContext): boolean => !reviewDraft(d, ctx).some((i) => i.blocking);

/** Totals for the review bar: money out, money in, and transfers (never counted as either). */
export function captureTotals(drafts: readonly CaptureDraft[]): { out: Cents; in: Cents; moved: Cents } {
  let out = 0;
  let inn = 0;
  let moved = 0;
  for (const d of drafts) {
    const a = d.amountCents ?? 0;
    if (d.kind === 'expense') out += a;
    else if (d.kind === 'transfer') moved += a;
    else inn += a;
  }
  return { out, in: inn, moved };
}

/**
 * Phase 4B.1: the default-account note ("No account was mentioned, so … is used.") said once for the batch instead of on
 * every draft. When two or more drafts use the same default account without naming one, returns one batch note and the
 * drafts whose own copy of that note is left out; otherwise (a single such draft) the note stays on the draft. Only
 * this informational note is moved: blocking issues, field-source labels ("your default") and approval are unchanged.
 */
export function batchAccountNote(drafts: readonly CaptureDraft[], reviews: ReadonlyMap<string, readonly Issue[]>, ctx: CaptureContext): { notes: string[]; draftIds: Set<string> } {
  const byAccount = new Map<string, string[]>();
  for (const d of drafts) {
    if (!d.accountId || !reviews.get(d.id)?.some((i) => i.code === 'account_default')) continue;
    byAccount.set(d.accountId, [...(byAccount.get(d.accountId) ?? []), d.id]);
  }
  const notes: string[] = [];
  const draftIds = new Set<string>();
  for (const [accountId, ids] of byAccount) {
    if (ids.length < 2) continue;
    const name = ctx.accounts.find((a) => a.id === accountId)?.name ?? tr('your default account', 'tu cuenta predeterminada');
    notes.push(tr(`No account was mentioned in ${ids.length === drafts.length ? `these ${ids.length} drafts` : `${ids.length} of these drafts`}, so ${name} is used for them.`, `No se mencionó ninguna cuenta en ${ids.length === drafts.length ? `estos ${ids.length} borradores` : `${ids.length} de estos borradores`}, así que se usa ${name}.`));
    for (const id of ids) draftIds.add(id);
  }
  return { notes, draftIds };
}

/** Phase 4B.1: a draft's issues as its card shows them (without the default-account note when the batch says it). */
export const draftCardIssues = (issues: readonly Issue[], draftId: string, batch: { draftIds: Set<string> }): Issue[] =>
  batch.draftIds.has(draftId) ? issues.filter((i) => i.code !== 'account_default') : [...issues];

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  CAPTURE_OCCURRENCE_CLEAR = CAPTURE_OCCURRENCE_CLEAR__();
});
