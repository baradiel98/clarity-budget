import { merchantKey, occurrenceEvidence, type Occurrence } from '@clarity/engine';
import { diffDays, parseISO, type Account, type Cents, type CurrencyCode, type ID, type ISODate, type RecurringItem, type Transaction } from '@clarity/shared';

/**
 * Phase 6A: repeated-payment detection. Pure and deterministic: the same input always gives the same output, in the same
 * order, with the same ids. It reads recorded expenses only and never creates or changes a transaction or a scheduled
 * item. It describes what the records show ("a repeated payment"); it can't know whether something is a bill, a
 * subscription or a habit, so it never says so. No balance, Safe to Spend or forecast figure is calculated here.
 */

export type Cadence = 'weekly' | 'biweekly' | 'monthly';
export type PatternConfidence = 'likely' | 'possible';

/** One recorded expense behind a pattern. `amountCents` is the amount paid (positive), in the pattern's currency. */
export interface PatternOccurrence {
  transactionId: ID;
  accountId: ID;
  date: ISODate;
  amountCents: Cents;
  merchant: string;
  categoryId: ID | null;
}

/** A scheduled item this pattern may already be (same currency, category, a similar amount and timing, a different name). */
export interface PossibleScheduledMatch {
  recurringId: ID;
  name: string;
}

export interface RecurringPattern {
  /** Stable identity: `recurring:<currency>:<merchant key>:<cadence>`. Never random, never a timestamp. */
  id: string;
  kind: 'repeated_payment';
  /** The payee as last recorded (for display); `merchantKey` is the normalized key the records were grouped by. */
  merchant: string;
  merchantKey: string;
  currency: CurrencyCode;
  cadence: Cadence;
  /** 'likely': four or more consistent occurrences; 'possible': three, or possibly already scheduled. */
  confidence: PatternConfidence;
  /** The latest occurrence is within 1.5 cycles of `today`. */
  active: boolean;
  /** 'new': no scheduled item resembles it. 'possibly_scheduled': see `possiblyScheduledAs`; it may already be planned. */
  qualification: 'new' | 'possibly_scheduled';
  possiblyScheduledAs: PossibleScheduledMatch[];
  /** The consecutive run of payments the pattern rests on, oldest first. */
  occurrences: PatternOccurrence[];
  /** Days between consecutive occurrences (length = occurrences − 1). */
  intervalsDays: number[];
  /** Days from the latest occurrence to `today`. */
  daysSinceLast: number;
  amount: {
    /** 'fixed': the spread (max − min) is at most 10% of the median; otherwise 'variable'. */
    kind: 'fixed' | 'variable';
    minCents: Cents;
    maxCents: Cents;
    medianCents: Cents;
    spreadCents: Cents;
  };
  /** Distinct accounts and categories among the occurrences, in first-seen order. */
  accountIds: ID[];
  categoryIds: (ID | null)[];
}

/** A payee whose records are already tied to, or clearly named after, a scheduled item: not reported as a pattern. */
export interface SuppressedPattern {
  merchantKey: string;
  currency: CurrencyCode;
  reason: 'linked' | 'name_match';
  recurringId: ID;
  transactionIds: ID[];
}

export interface RecurringDetection {
  patterns: RecurringPattern[];
  suppressed: SuppressedPattern[];
}

export interface RecurringDetectionInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'currency'>[];
  recurring: readonly RecurringItem[];
  today: ISODate;
}

/** Interval bands, in days. They don't overlap, so a run of intervals can only fit one cadence. */
const BANDS: Record<Cadence, { min: number; max: number; cycle: number }> = {
  weekly: { min: 6, max: 8, cycle: 7 },
  biweekly: { min: 13, max: 15, cycle: 14 },
  /** Wider than a calendar month (weekend shifts, month ends); each step must also keep the day of the month (±3). */
  monthly: { min: 25, max: 35, cycle: 30 },
};
const CADENCES: readonly Cadence[] = ['weekly', 'biweekly', 'monthly'];
export const MIN_OCCURRENCES = 3;
export const LIKELY_OCCURRENCES = 4;
const DAY_OF_MONTH_TOLERANCE = 3;

/** Days between two days of the month, wrapping at the month end (the 30th and the 1st are 2 apart). */
function dayOfMonthDistance(a: ISODate, b: ISODate): number {
  const d = Math.abs(parseISO(a).d - parseISO(b).d);
  return Math.min(d, 31 - d);
}

function fits(cadence: Cadence, from: ISODate, to: ISODate): boolean {
  const gap = diffDays(to, from);
  const band = BANDS[cadence];
  if (gap < band.min || gap > band.max) return false;
  return cadence !== 'monthly' || dayOfMonthDistance(from, to) <= DAY_OF_MONTH_TOLERANCE;
}

/** Median of positive integers, rounded down: integer cents only. */
function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : Math.floor((s[mid - 1]! + s[mid]!) / 2);
}

const byDateThenId = (a: PatternOccurrence, b: PatternOccurrence) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.transactionId < b.transactionId ? -1 : a.transactionId > b.transactionId ? 1 : 0);

/**
 * The most recent unbroken run: walking back from the latest payment, every step must fit the same cadence. An extra
 * payment, a missed cycle or a step of another length ends the run (earlier payments are not stitched across it).
 */
function latestRun(occ: readonly PatternOccurrence[]): { cadence: Cadence; run: PatternOccurrence[] } | null {
  let best: { cadence: Cadence; run: PatternOccurrence[] } | null = null;
  for (const cadence of CADENCES) {
    let i = occ.length - 1;
    while (i > 0 && fits(cadence, occ[i - 1]!.date, occ[i]!.date)) i--;
    const run = occ.slice(i);
    if (run.length >= MIN_OCCURRENCES && (!best || run.length > best.run.length)) best = { cadence, run };
  }
  return best;
}

/** Does this scheduled item's schedule repeat at this cadence (and, for monthly, near this day of the month)? */
function scheduleResembles(item: RecurringItem, cadence: Cadence, lastDate: ISODate): boolean {
  const s = item.schedule;
  if (cadence === 'weekly') return s.freq === 'weekly' && s.interval === 1;
  if (cadence === 'biweekly') return s.freq === 'weekly' && s.interval === 2;
  if (s.freq !== 'monthly' || s.interval !== 1) return false;
  const day = s.day === 'last' ? 31 : s.day;
  const d = Math.abs(day - parseISO(lastDate).d);
  return Math.min(d, 31 - d) <= DAY_OF_MONTH_TOLERANCE;
}

/** The scheduled item's own amount, when it has one: a fixed amount, or the user's estimate for a variable one. */
const itemCents = (item: RecurringItem): Cents | null => (item.amount.type === 'fixed' || item.amount.type === 'variable' ? item.amount.cents : null);

export function detectRecurringPayments(input: RecurringDetectionInput): RecurringDetection {
  const currencyOf = new Map(input.accounts.map((a) => [a.id, a.currency] as const));
  // Scheduled items that pay something (not income, not transfers), with their account's currency.
  const payItems = input.recurring.filter((r) => r.kind === 'bill' || r.kind === 'subscription').map((r) => ({ item: r, currency: currencyOf.get(r.accountId) }));

  // 1. Recorded purchases only, grouped by currency and payee. One pass; O(n).
  const groups = new Map<string, { currency: CurrencyCode; key: string; occ: PatternOccurrence[]; linkedTo: Set<ID> }>();
  for (const t of input.transactions) {
    if (t.kind !== 'expense' || t.transferGroupId || t.amountCents >= 0 || t.date > input.today) continue;
    const currency = currencyOf.get(t.accountId);
    if (!currency) continue;
    const key = merchantKey(t.merchant);
    if (!key) continue;
    const gk = `${currency}\u0000${key}`;
    let g = groups.get(gk);
    if (!g) groups.set(gk, (g = { currency, key, occ: [], linkedTo: new Set() }));
    g.occ.push({ transactionId: t.id, accountId: t.accountId, date: t.date, amountCents: -t.amountCents, merchant: t.merchant, categoryId: t.categoryId });
    if (t.occurrenceRef) g.linkedTo.add(t.occurrenceRef.recurringId);
  }

  const patterns: RecurringPattern[] = [];
  const suppressed: SuppressedPattern[] = [];
  for (const g of groups.values()) {
    if (g.occ.length < MIN_OCCURRENCES) continue;
    g.occ.sort(byDateThenId);
    const found = latestRun(g.occ);
    if (!found) continue;
    const { cadence, run } = found;
    const last = run[run.length - 1]!;
    const ids = run.map((o) => o.transactionId);

    // 2. Already planned? The user linked these payments to a scheduled item, or one is clearly named after this payee.
    const linked = [...g.linkedTo].sort()[0];
    if (linked) { suppressed.push({ merchantKey: g.key, currency: g.currency, reason: 'linked', recurringId: linked, transactionIds: ids }); continue; }
    const sameCurrency = payItems.filter((p) => p.currency === g.currency).map((p) => p.item);
    // occurrenceEvidence reads only the item's name and id (and the payee text); the rest of an occurrence isn't needed here.
    const named = sameCurrency.filter((r) => occurrenceEvidence({ accountId: last.accountId, date: last.date, amountCents: -last.amountCents, merchant: last.merchant }, { name: r.name, recurringId: r.id } as Occurrence) === 'name');
    if (named.length) { suppressed.push({ merchantKey: g.key, currency: g.currency, reason: 'name_match', recurringId: [...named].sort((a, b) => (a.id < b.id ? -1 : 1))[0]!.id, transactionIds: ids }); continue; }

    // 3. The pattern itself.
    const amounts = run.map((o) => o.amountCents);
    const med = median(amounts);
    const minCents = Math.min(...amounts);
    const maxCents = Math.max(...amounts);
    const spread = maxCents - minCents;
    const fixed = spread * 10 <= med; // spread ≤ 10% of the median, in integers
    // Uncertain resemblance: same category, an amount within 10%, the same rhythm, but not the same name.
    const cats = [...new Set(run.map((o) => o.categoryId))];
    const possibly = sameCurrency
      .filter((r) => r.categoryId !== null && cats.includes(r.categoryId) && scheduleResembles(r, cadence, last.date))
      .filter((r) => { const c = itemCents(r); return c !== null && Math.abs(c - med) * 10 <= med; })
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((r) => ({ recurringId: r.id, name: r.name }));
    const daysSinceLast = diffDays(input.today, last.date);
    patterns.push({
      id: `recurring:${g.currency}:${g.key}:${cadence}`,
      kind: 'repeated_payment',
      merchant: last.merchant,
      merchantKey: g.key,
      currency: g.currency,
      cadence,
      confidence: run.length >= LIKELY_OCCURRENCES && possibly.length === 0 ? 'likely' : 'possible',
      active: daysSinceLast * 2 <= BANDS[cadence].cycle * 3, // within 1.5 cycles
      qualification: possibly.length ? 'possibly_scheduled' : 'new',
      possiblyScheduledAs: possibly,
      occurrences: run,
      intervalsDays: run.slice(1).map((o, i) => diffDays(o.date, run[i]!.date)),
      daysSinceLast,
      amount: { kind: fixed ? 'fixed' : 'variable', minCents, maxCents, medianCents: med, spreadCents: spread },
      accountIds: [...new Set(run.map((o) => o.accountId))],
      categoryIds: cats,
    });
  }

  // 4. Stable order: likely before possible, active before inactive, then by id.
  const rank = (p: RecurringPattern) => (p.confidence === 'likely' ? 0 : 2) + (p.active ? 0 : 1);
  patterns.sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  suppressed.sort((a, b) => (`${a.currency}:${a.merchantKey}` < `${b.currency}:${b.merchantKey}` ? -1 : 1));
  return { patterns, suppressed };
}
