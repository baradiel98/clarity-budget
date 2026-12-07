import { formatCents, formatShortDate, tr, formatWeekdayDate, type Account, type CurrencyCode, type ID, type ISODate, type RecurringItem, type Transaction } from '@clarity/shared';
import { merchantKey } from '@clarity/engine';
import { insightResolver, markOf, type InsightMark, type InsightStateLike, type InsightStates } from './state';
import { detectRecurringPayments, LIKELY_OCCURRENCES, MIN_OCCURRENCES, type Cadence, type RecurringDetection, type RecurringPattern } from './recurring';

/**
 * Phase 6B: what the Insights screen shows, from the detector's output only. Nothing here calculates a balance, Safe to
 * Spend or a forecast, and nothing changes a record. Amounts are the detector's own (median, minimum, maximum) in the
 * pattern's currency; currencies are never added together or converted.
 */

export const INSIGHTS_TITLE = 'Insights';
export const INSIGHT_KIND_LABEL = 'Repeated payment';
export const INSIGHTS_INTRO = 'Patterns in your recorded transactions: payments that repeat, and changes in spending. Clarity looks only at what you have recorded or imported, so a pattern may be incomplete, and a payment made elsewhere won’t appear.';
export const INSIGHTS_BOUNDARY = 'Insights never change your balances, Safe to Spend, Planning or What-if on their own. Nothing is added to your schedule unless you choose Add to Planning and save it.';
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
export const INSIGHTS_HOME_LINE = (n: number) => tr(`${n} repeated payment${n === 1 ? '' : 's'} found in your records`, `${n} ${n === 1 ? 'pago repetido encontrado' : 'pagos repetidos encontrados'} en tus registros`);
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

export interface InsightCard extends InsightMark {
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
  /** Keys of the findings hidden now (for "Show dismissed"). */
  dismissedKeys: string[];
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

/** Phase 6F fingerprint: confidence, scheduled-match status, fixed/variable, cadence (new payments alone don't change it). */
export const recurringFingerprint = (p: RecurringPattern) => `${p.confidence}|${p.qualification}|${p.amount.kind}|${p.cadence}`;

function card(p: RecurringPattern, input: InsightsInput, mark: InsightMark): InsightCard {
  const cur = p.currency;
  const money = (c: number) => formatCents(c, cur);
  const a = p.amount;
  const amountText = a.minCents === a.maxCents ? money(a.medianCents) : `${money(a.minCents)} to ${money(a.maxCents)}, typically ${money(a.medianCents)}`;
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
    ...mark,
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

/**
 * The Insights screen's content. `states`: a session set of dismissed keys (demo mode), or the saved dismissals and
 * acknowledgements (Phase 6F), which apply only while a finding's fingerprint is unchanged.
 */
export function buildInsightsView(input: InsightsInput, states: InsightStates = new Set(), detection?: RecurringDetection): InsightsView {
  const d = detection ?? detectRecurringPayments(input);
  const resolve = insightResolver(states);
  const marked = d.patterns.map((p) => ({ p, m: markOf(resolve, p.id, recurringFingerprint(p), p.occurrences.map((o) => o.transactionId)) }));
  const shown = marked.filter((x) => !x.m.hidden);
  const dismissedCount = d.patterns.length - shown.length;
  const cards = shown.map(({ p, m: { hidden: _h, ...mark } }) => card(p, input, mark));
  const state: InsightsState = d.patterns.length === 0 ? (insufficientHistory(input) ? 'insufficient_history' : 'none') : shown.length === 0 ? 'all_dismissed' : 'ready';
  return {
    state,
    likely: cards.filter((c) => c.confidence === 'likely'),
    possible: cards.filter((c) => c.confidence === 'possible'),
    dismissedCount,
    dismissedKeys: marked.filter((x) => x.m.hidden).map((x) => x.p.id),
    alreadyScheduledCount: d.suppressed.length,
  };
}

/**
 * Session-only insight state (demo mode, and the Phase 6B behaviour): in memory only, never written to storage, a
 * backup or anywhere else; gone when Clarity locks or closes. Same rules as saved state: a dismissal or acknowledgement
 * applies while the fingerprint is unchanged ('*' when dismissed without one).
 */
export interface SessionDismissals {
  has(id: string): boolean;
  /** Keys dismissed (session set, as in Phase 6B). */
  ids(): ReadonlySet<string>;
  /** Every record, with fingerprints (dismissed and acknowledged). */
  records(): readonly InsightStateLike[];
  dismiss(id: string, fingerprint?: string): void;
  acknowledge(id: string, fingerprint: string): void;
  /** Removes the state of these keys. */
  clear(keys: readonly string[]): void;
  restoreAll(): void;
  /** Restores only the ids starting with `prefix` (e.g. 'recurring:' or 'spending:'). */
  restoreMatching(prefix: string): void;
  subscribe(fn: () => void): () => void;
}

export function createSessionDismissals(): SessionDismissals {
  let recs: readonly InsightStateLike[] = [];
  let set: ReadonlySet<string> = new Set();
  const subs = new Set<() => void>();
  const update = (next: readonly InsightStateLike[]) => {
    recs = next;
    set = new Set(next.filter((r) => r.status === 'dismissed').map((r) => r.insightKey));
    subs.forEach((f) => f());
  };
  const put = (r: InsightStateLike) => {
    const cur = recs.find((x) => x.insightKey === r.insightKey);
    if (cur && cur.status === r.status && cur.fingerprint === r.fingerprint) return;
    update([...recs.filter((x) => x.insightKey !== r.insightKey), r]);
  };
  return {
    has: (id) => set.has(id),
    ids: () => set,
    records: () => recs,
    dismiss: (id, fingerprint = '*') => put({ insightKey: id, status: 'dismissed', fingerprint }),
    acknowledge: (id, fingerprint) => put({ insightKey: id, status: 'acknowledged', fingerprint }),
    clear: (keys) => { const k = new Set(keys); if (recs.some((r) => k.has(r.insightKey))) update(recs.filter((r) => !k.has(r.insightKey))); },
    restoreAll: () => { if (recs.length) update([]); },
    restoreMatching: (prefix) => { if (recs.some((r) => r.insightKey.startsWith(prefix))) update(recs.filter((r) => !r.insightKey.startsWith(prefix))); },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
