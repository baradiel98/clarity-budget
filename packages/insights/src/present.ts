import { formatCents, formatShortDate, formatWeekdayDate, type Account, type CurrencyCode, type ID, type ISODate, type RecurringItem, type Transaction } from '@clarity/shared';
import { merchantKey } from '@clarity/engine';
import { detectRecurringPayments, LIKELY_OCCURRENCES, MIN_OCCURRENCES, type Cadence, type RecurringDetection, type RecurringPattern } from './recurring';

/**
 * Phase 6B: what the Insights screen shows, from the detector's output only. Nothing here calculates a balance, Safe to
 * Spend or a forecast, and nothing changes a record. Amounts are the detector's own (median, minimum, maximum) in the
 * pattern's currency; currencies are never added together or converted.
 */

export const INSIGHTS_TITLE = 'Insights';
export const INSIGHT_KIND_LABEL = 'Repeated payment';
export const INSIGHTS_INTRO = 'Patterns in your recorded transactions: payments that repeat, and changes in spending. Clarity looks only at what you have recorded or imported, so a pattern may be incomplete, and a payment made elsewhere won’t appear.';
export const INSIGHTS_BOUNDARY = 'Insights never change your balances, Safe to Spend, Planning or What-if, and never add anything to your schedule.';
export const INSIGHTS_LIKELY_TITLE = 'Likely';
export const INSIGHTS_LIKELY_HINT = `${LIKELY_OCCURRENCES} or more payments in a row, at a steady rhythm.`;
export const INSIGHTS_POSSIBLE_TITLE = 'Possible';
export const INSIGHTS_POSSIBLE_HINT = `Only ${MIN_OCCURRENCES} payments so far, or it may already be in your schedule. Worth a look; not a conclusion.`;
export const INSIGHTS_DISMISS_NOTE = 'Dismissing only hides this insight until Clarity is closed or locked. It doesn’t delete any transaction or change any figure.';
export const INSIGHTS_LOADING = 'Checking your recorded transactions…';
export const INSIGHTS_INSUFFICIENT_TITLE = 'Not enough history yet';
export const INSIGHTS_INSUFFICIENT = `Clarity needs at least ${MIN_OCCURRENCES} recorded payments to the same payee before it can look for a pattern. Add or import more transactions and check back.`;
export const INSIGHTS_NONE_TITLE = 'No repeated payments found';
export const INSIGHTS_NONE = 'Nothing in your recorded transactions repeats at a weekly, every-two-weeks or monthly rhythm, apart from payments already in your schedule.';
export const INSIGHTS_ALL_DISMISSED_TITLE = 'All insights dismissed';
export const INSIGHTS_ALL_DISMISSED = 'You dismissed every insight for now. They come back the next time Clarity is opened, or now if you show them again.';
export const INSIGHTS_SHOW_DISMISSED = (n: number) => `Show ${n} dismissed`;
export const INSIGHTS_ALREADY_SCHEDULED = (n: number) => `${n} other repeated payee${n === 1 ? ' is' : 's are'} not listed: ${n === 1 ? 'its' : 'their'} payments are already linked to, or named like, an item in your schedule.`;
export const INSIGHTS_HOME_LINE = (n: number) => `${n} repeated payment${n === 1 ? '' : 's'} found in your records`;
export const INSIGHTS_VIEW_TRANSACTIONS = 'View in Transactions';

const FREQUENCY: Record<Cadence, string> = { weekly: 'Every week', biweekly: 'Every two weeks', monthly: 'Every month' };
const APART: Record<Cadence, string> = { weekly: 'about a week apart', biweekly: 'about two weeks apart', monthly: 'about a month apart' };

export interface InsightEvidence {
  transactionId: ID;
  date: ISODate;
  dateText: string;
  amountText: string;
  accountName: string;
}

export interface InsightCard {
  id: string;
  confidence: 'likely' | 'possible';
  confidenceLabel: string;
  kindLabel: string;
  payee: string;
  currency: CurrencyCode;
  /** Shown when the pattern's currency differs from the base currency, so amounts are never read as base-currency money. */
  currencyNote?: string;
  frequency: string;
  /** The detector's figures: one amount when every payment was the same, else the typical (median) amount and the range. */
  amountText: string;
  amountKind: string;
  count: number;
  lastPaidDate: ISODate;
  lastPaidText: string;
  /** Present when the latest payment is more than 1.5 cycles ago (the detector's `active` is false). */
  inactiveText?: string;
  why: string;
  /** Possible match that may already be scheduled under another name. */
  scheduledNote?: string;
  evidence: InsightEvidence[];
  /** Existing Transactions filter: payee text and the run's date range. */
  transactions: { q: string; from: ISODate; to: ISODate };
}

export type InsightsState = 'insufficient_history' | 'none' | 'all_dismissed' | 'ready';

export interface InsightsView {
  state: InsightsState;
  likely: InsightCard[];
  possible: InsightCard[];
  dismissedCount: number;
  /** Repeated payees not listed because they are already in the schedule (never shown as insights). */
  alreadyScheduledCount: number;
}

export interface InsightsInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[];
  recurring: readonly RecurringItem[];
  today: ISODate;
  baseCurrency: CurrencyCode;
}

function card(p: RecurringPattern, input: InsightsInput): InsightCard {
  const cur = p.currency;
  const money = (c: number) => formatCents(c, cur);
  const a = p.amount;
  const amountText = a.minCents === a.maxCents ? money(a.medianCents) : `${money(a.minCents)}–${money(a.maxCents)}, typically ${money(a.medianCents)}`;
  const last = p.occurrences[p.occurrences.length - 1]!;
  const name = (id: ID) => input.accounts.find((x) => x.id === id)?.name ?? 'Account';
  const gaps = p.intervalsDays.join(', ');
  const n = p.occurrences.length;
  const reason = p.qualification === 'possibly_scheduled'
    ? 'It is listed as Possible because a scheduled item looks similar.'
    : p.confidence === 'likely'
      ? `It is listed as Likely: ${n} payments in a row at the same rhythm.`
      : `It is listed as Possible: only ${n} payments so far.`;
  const why = `${n} recorded payments to ${p.merchant}, ${APART[p.cadence]} (${gaps} days between them), ${a.kind === 'fixed' ? 'for about the same amount each time' : 'for amounts that vary'}. ${reason}`;
  const names = p.possiblyScheduledAs.map((m) => `“${m.name}”`).join(', ');
  return {
    id: p.id,
    confidence: p.confidence,
    confidenceLabel: p.confidence === 'likely' ? INSIGHTS_LIKELY_TITLE : INSIGHTS_POSSIBLE_TITLE,
    kindLabel: INSIGHT_KIND_LABEL,
    payee: p.merchant,
    currency: cur,
    ...(cur !== input.baseCurrency ? { currencyNote: `Amounts in ${cur}` } : {}),
    frequency: FREQUENCY[p.cadence],
    amountText,
    amountKind: a.kind === 'fixed' ? 'About the same each time' : 'Amount varies',
    count: n,
    lastPaidDate: last.date,
    lastPaidText: formatWeekdayDate(last.date),
    ...(!p.active ? { inactiveText: `No payment in the last ${p.daysSinceLast} days; it may have stopped.` } : {}),
    why,
    ...(p.qualification === 'possibly_scheduled' ? { scheduledNote: `May already be in your schedule as ${names}. Check Planning before adding anything.` } : {}),
    evidence: [...p.occurrences].reverse().map((o) => ({ transactionId: o.transactionId, date: o.date, dateText: formatShortDate(o.date), amountText: money(o.amountCents), accountName: name(o.accountId) })),
    transactions: { q: p.merchant, from: p.occurrences[0]!.date, to: last.date },
  };
}

/**
 * True when no payee has enough recorded purchases for the detector to look at: fewer than MIN_OCCURRENCES each, counted
 * the way the detector groups them (same currency and payee; recorded expenses up to today, no transfers).
 */
function insufficientHistory(input: InsightsInput): boolean {
  const cur = new Map(input.accounts.map((a) => [a.id, a.currency] as const));
  const counts = new Map<string, number>();
  for (const t of input.transactions) {
    const c = cur.get(t.accountId);
    if (t.kind !== 'expense' || t.transferGroupId || t.amountCents >= 0 || t.date > input.today || !c) continue;
    const key = merchantKey(t.merchant);
    if (!key) continue;
    const k = `${c}\u0000${key}`;
    const n = (counts.get(k) ?? 0) + 1;
    if (n >= MIN_OCCURRENCES) return false;
    counts.set(k, n);
  }
  return true;
}

/** The Insights screen's content. `dismissed` holds ids dismissed in this session (never stored). */
export function buildInsightsView(input: InsightsInput, dismissed: ReadonlySet<string> = new Set(), detection?: RecurringDetection): InsightsView {
  const d = detection ?? detectRecurringPayments(input);
  const shown = d.patterns.filter((p) => !dismissed.has(p.id));
  const dismissedCount = d.patterns.length - shown.length;
  const cards = shown.map((p) => card(p, input));
  const state: InsightsState = d.patterns.length === 0 ? (insufficientHistory(input) ? 'insufficient_history' : 'none') : shown.length === 0 ? 'all_dismissed' : 'ready';
  return {
    state,
    likely: cards.filter((c) => c.confidence === 'likely'),
    possible: cards.filter((c) => c.confidence === 'possible'),
    dismissedCount,
    alreadyScheduledCount: d.suppressed.length,
  };
}

/**
 * Session-only dismissals: an in-memory set, never written to storage, a backup or anywhere else. Each app keeps one
 * for as long as it runs and clears it when it locks (Phase 6F decides persistent acknowledgement).
 */
export interface SessionDismissals {
  has(id: string): boolean;
  ids(): ReadonlySet<string>;
  dismiss(id: string): void;
  restoreAll(): void;
  /** Restores only the ids starting with `prefix` (e.g. 'recurring:' or 'spending:'). */
  restoreMatching(prefix: string): void;
  subscribe(fn: () => void): () => void;
}

export function createSessionDismissals(): SessionDismissals {
  let set: ReadonlySet<string> = new Set();
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((f) => f());
  return {
    has: (id) => set.has(id),
    ids: () => set,
    dismiss: (id) => { if (!set.has(id)) { set = new Set([...set, id]); emit(); } },
    restoreAll: () => { if (set.size) { set = new Set(); emit(); } },
    restoreMatching: (prefix) => { const next = new Set([...set].filter((id) => !id.startsWith(prefix))); if (next.size !== set.size) { set = next; emit(); } },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
