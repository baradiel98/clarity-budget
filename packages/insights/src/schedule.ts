import { nextScheduleDate, occurrenceEvidence, type Occurrence } from '@clarity/engine';
import { addDays, endOfMonth, formatCents, formatShortDate, maxISO, parseISO, type Account, type Cents, type CurrencyCode, type ID, type ISODate, type RecurringItem, type RecurringKind, type Schedule, type Transaction, tr, onLocale } from '@clarity/shared';
import { detectRecurringPayments, type Cadence, type RecurringPattern } from './recurring';
import { recurringFingerprint } from './present';

/**
 * Phase 8D: "Add to Planning" from a repeated payment. This only PROPOSES a scheduled item for the existing scheduled-item
 * form; the user reviews and edits it, and the existing `createRecurring` saves it. Nothing here changes a record.
 *
 * Only what the records support is proposed:
 *  - the name is the payee as last recorded (so the existing name rule recognizes the new item as this payee's);
 *  - the amount is "the same every time" only when every payment in the run was exactly the same; otherwise it "varies",
 *    with the median as the estimate (the detector's own figure), never a made-up fixed amount;
 *  - the rhythm is the detected cadence; the next date is the first date of that rhythm after the latest payment and not
 *    before today (the latest payment already happened and is recorded, so it is never planned again);
 *  - the account and the category only when every payment used the same one; otherwise the user chooses.
 *
 * At save time `checkScheduleProposal` looks again at the current records: an equivalent scheduled item (created or
 * linked since the form opened) stops the save; a similar item needs the user's explicit confirmation; changed evidence
 * is refused. The detector, its rules and the forecast are unchanged.
 */
export interface ScheduleProposal {
  patternId: string;
  /** The detector's fingerprint when the form opened (confidence, scheduled-match status, fixed/variable, cadence). */
  fingerprint: string;
  /** The detector's amount pattern when the form opened; a change (fixed ↔ variable) makes the proposal stale. */
  detectedAmountKind: 'fixed' | 'variable';
  payee: string;
  merchantKey: string;
  currency: CurrencyCode;
  evidenceTxIds: ID[];
  latestDate: ISODate;
  name: string;
  kind: Extract<RecurringKind, 'bill' | 'subscription'>;
  /** Null when the payments came from more than one account: the user chooses. */
  accountId: ID | null;
  /** Null when the payments were in more than one category, or none: the user chooses (or leaves it empty). */
  categoryId: ID | null;
  amount: { type: 'fixed' | 'variable'; cents: Cents };
  freq: Cadence;
  /** Monthly: the payments are on the last day of the month. */
  lastDay: boolean;
  nextDate: ISODate;
  /** Plain-language notes for the form (no figure is hidden in them; amounts are formatted in the pattern's currency). */
  notes: string[];
  /** A scheduled item that looks similar (the detector's own "possibly scheduled" finding): saving needs confirmation. */
  similar: { recurringId: ID; name: string }[];
}

const STEP: Record<Cadence, Schedule> = {
  weekly: { freq: 'weekly', interval: 1, anchor: '2000-01-01' },
  biweekly: { freq: 'weekly', interval: 2, anchor: '2000-01-01' },
  monthly: { freq: 'monthly', interval: 1, day: 1, anchor: '2000-01-01' },
};

/** The schedule the form will build for a cadence, anchored on `anchor` (the latest payment). */
export function cadenceSchedule(freq: Cadence, anchor: ISODate, lastDay: boolean): Schedule {
  const s = STEP[freq];
  if (s.freq === 'monthly') return { freq: 'monthly', interval: 1, day: lastDay ? 'last' : parseISO(anchor).d, anchor };
  return { ...s, anchor } as Schedule;
}

/** The first date of the detected rhythm after the latest payment, and not before today. */
export function proposedNextDate(freq: Cadence, latest: ISODate, lastDay: boolean, today: ISODate): ISODate {
  return nextScheduleDate(cadenceSchedule(freq, latest, lastDay), maxISO(today, addDays(latest, 1)))!;
}

export interface ProposalInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency' | 'archived'>[];
  recurring: readonly RecurringItem[];
  today: ISODate;
}

export function proposalFromPattern(p: RecurringPattern, input: ProposalInput): ScheduleProposal {
  const last = p.occurrences[p.occurrences.length - 1]!;
  const money = (c: Cents) => formatCents(c, p.currency);
  const same = p.amount.minCents === p.amount.maxCents;
  const lastDay = p.cadence === 'monthly' && p.occurrences.every((o) => o.date === endOfMonth(o.date)) && parseISO(last.date).d >= 28;
  const activeAccounts = p.accountIds.filter((id) => input.accounts.some((a) => a.id === id && !a.archived));
  const notes: string[] = [];
  notes.push(same
    ? tr(`Every one of the ${p.occurrences.length} payments was ${money(p.amount.medianCents)}, so the amount is proposed as the same every time.`, `Cada uno de los ${p.occurrences.length} pagos fue de ${money(p.amount.medianCents)}, así que se propone el mismo monto cada vez.`)
    : tr(`The payments varied from ${money(p.amount.minCents)} to ${money(p.amount.maxCents)}, so the amount is proposed as varying, with ${money(p.amount.medianCents)} (the typical payment) as the estimate.`, `Los pagos variaron de ${money(p.amount.minCents)} a ${money(p.amount.maxCents)}, así que se propone un monto variable, con ${money(p.amount.medianCents)} (el pago típico) como estimado.`));
  notes.push(tr(`The next date follows the payments’ rhythm from the latest one, on ${formatShortDate(last.date)}.`, `La próxima fecha sigue el ritmo de los pagos a partir del más reciente, el ${formatShortDate(last.date)}.`));
  if (activeAccounts.length !== 1) notes.push(p.accountIds.length > 1 ? tr('The payments came from more than one account: choose the one it is paid from.', 'Los pagos salieron de más de una cuenta: elige la cuenta desde la que se paga.') : tr('The account these payments came from is archived: choose the one it is paid from.', 'La cuenta de la que salieron estos pagos está archivada: elige la cuenta desde la que se paga.'));
  if (p.categoryIds.length > 1) notes.push(tr('The payments were in more than one category: choose one, or leave it empty.', 'Los pagos estaban en más de una categoría: elige una o déjala vacía.'));
  if (!p.active) notes.push(tr(`There has been no payment in the last ${p.daysSinceLast} days; it may have stopped.`, `No ha habido pagos en los últimos ${p.daysSinceLast} días; puede que se haya detenido.`));
  return {
    patternId: p.id,
    fingerprint: recurringFingerprint(p),
    detectedAmountKind: p.amount.kind,
    payee: p.merchant,
    merchantKey: p.merchantKey,
    currency: p.currency,
    evidenceTxIds: p.occurrences.map((o) => o.transactionId),
    latestDate: last.date,
    name: p.merchant,
    kind: 'bill',
    accountId: activeAccounts.length === 1 ? activeAccounts[0]! : null,
    categoryId: p.categoryIds.length === 1 ? p.categoryIds[0]! : null,
    amount: same ? { type: 'fixed', cents: p.amount.medianCents } : { type: 'variable', cents: p.amount.medianCents },
    freq: p.cadence,
    lastDay,
    nextDate: proposedNextDate(p.cadence, last.date, lastDay, input.today),
    notes,
    similar: p.possiblyScheduledAs,
  };
}

/** The proposal for a repeated payment the detector finds now (null if it isn't found any more). */
export function scheduleProposal(patternId: string, input: ProposalInput): ScheduleProposal | null {
  const p = detectRecurringPayments(input).patterns.find((x) => x.id === patternId);
  return p ? proposalFromPattern(p, input) : null;
}

/**
 * Would Insights recognize a scheduled item with this name as this payee's (the detector's existing name rule)? A renamed
 * item is still saved; the form only says that the payments would then stay listed in Insights.
 */
export function nameRecognized(name: string, proposal: Pick<ScheduleProposal, 'payee' | 'latestDate'>): boolean {
  if (!name.trim()) return false;
  return occurrenceEvidence({ accountId: '', date: proposal.latestDate, amountCents: 0, merchant: proposal.payee }, { name: name.trim(), recurringId: '' } as Occurrence) === 'name';
}

export type ProposalCheck =
  | { ok: true; needsConfirmation: null }
  | { ok: true; needsConfirmation: { message: string; items: { recurringId: ID; name: string }[] } }
  | { ok: false; reason: 'already_planned'; message: string; recurringId: ID }
  | { ok: false; reason: 'stale' | 'account'; message: string };

const SCHEDULE_PROPOSAL_UI__ = () => ({
  action: tr('Add to Planning', 'Agregar a Planificación'),
  title: tr('Add to Planning', 'Agregar a Planificación'),
  intro: tr('Proposed from the payments Clarity found in your records. Check every detail and change anything before you save; nothing is added until you do.', 'Propuesto a partir de los pagos que Clarity encontró en tus registros. Revisa cada detalle y cambia lo que quieras antes de guardar; no se agrega nada hasta que lo hagas.'),
  renamed: (payee: string) => tr(`Insights recognizes this item by its name. If the name doesn’t match “${payee}”, these payments will still be listed in Insights.`, `Análisis reconoce este elemento por su nombre. Si el nombre no coincide con “${payee}”, estos pagos seguirán apareciendo en Análisis.`),
  confirm: tr('Add it anyway: it is a different payment', 'Agregarlo de todos modos: es un pago distinto'),
  saved: (name: string) => tr(`${name} was added to Planning. Insights now counts these payments as scheduled.`, `${name} se agregó a Planificación. Análisis ahora cuenta estos pagos como programados.`),
  cancelled: tr('Nothing was added to Planning.', 'No se agregó nada a Planificación.'),
} as const);
export let SCHEDULE_PROPOSAL_UI = SCHEDULE_PROPOSAL_UI__();

/**
 * Checked at save time against the records as they are now (the form may have been open while something changed). The
 * user's own choices (name, kind, account) are checked too.
 */
export function checkScheduleProposal(proposal: ScheduleProposal, chosen: { name: string; kind: RecurringKind; accountId: ID }, input: ProposalInput & { accounts: readonly Account[] }): ProposalCheck {
  const account = input.accounts.find((a) => a.id === chosen.accountId);
  if (!account || account.archived) return { ok: false, reason: 'account', message: tr('Choose the account it is paid from.', 'Elige la cuenta desde la que se paga.') };
  if (account.currency !== proposal.currency) return { ok: false, reason: 'account', message: tr(`These payments are in ${proposal.currency}. Choose an account in ${proposal.currency}; amounts in different currencies are never combined.`, `Estos pagos están en ${proposal.currency}. Elige una cuenta en ${proposal.currency}; los montos en monedas distintas nunca se combinan.`) };
  const d = detectRecurringPayments(input);
  const planned = d.suppressed.find((s) => s.merchantKey === proposal.merchantKey && s.currency === proposal.currency);
  if (planned) {
    const name = input.recurring.find((r) => r.id === planned.recurringId)?.name ?? tr('another scheduled item', 'otro elemento programado');
    return { ok: false, reason: 'already_planned', recurringId: planned.recurringId, message: tr(`These payments are already planned as “${name}” (it was added or linked since this form opened). Nothing was added; open Planning to check it.`, `Estos pagos ya están planeados como “${name}” (se agregó o vinculó desde que se abrió este formulario). No se agregó nada; abre Planificación para revisarlo.`) };
  }
  const p = d.patterns.find((x) => x.id === proposal.patternId);
  const ids = new Set(input.transactions.map((t) => t.id));
  if (!p || proposal.evidenceTxIds.some((id) => !ids.has(id)) || p.amount.kind !== proposal.detectedAmountKind) {
    return { ok: false, reason: 'stale', message: tr('Your records changed since this form opened, so these payments no longer match what was proposed. Nothing was added; open Insights again to start over.', 'Tus registros cambiaron desde que se abrió este formulario, así que estos pagos ya no coinciden con lo propuesto. No se agregó nada; abre Análisis de nuevo para empezar otra vez.') };
  }
  // never silently a duplicate: a scheduled item with the same name, or one the detector says looks similar
  const norm = (s: string) => s.trim().toLowerCase();
  const sameName = input.recurring.filter((r) => (r.kind === 'bill' || r.kind === 'subscription') && norm(r.name) === norm(chosen.name));
  const items = [...new Map([...p.possiblyScheduledAs, ...sameName.map((r) => ({ recurringId: r.id, name: r.name }))].map((x) => [x.recurringId, x])).values()];
  if (items.length) {
    return { ok: true, needsConfirmation: { items, message: tr(`This may already be planned as ${items.map((x) => `“${x.name}”`).join(', ')}. Check Planning; add it only if it is a different payment.`, `Puede que ya esté planeado como ${items.map((x) => `“${x.name}”`).join(', ')}. Revisa Planificación; agrégalo solo si es un pago distinto.`) } };
  }
  return { ok: true, needsConfirmation: null };
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  SCHEDULE_PROPOSAL_UI = SCHEDULE_PROPOSAL_UI__();
});
