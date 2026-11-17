import { merchantKey, periodTotals, spendingByCategory } from '@clarity/engine';
import { daysInMonth, formatCents, formatShortDate, monthNameLong, monthNameShort, type Account, type Category, type Cents, type CurrencyCode, type ID, type ISODate, type Transaction } from '@clarity/shared';

/**
 * Phase 6D: changes in recorded spending. Every amount is the engine's own reports semantics (`periodTotals`,
 * `spendingByCategory`): expenses minus refunds, splits by category, transfers and balance adjustments never counted.
 * They run on one currency at a time; currencies are never added together or compared. Nothing here changes a record,
 * a budget or a schedule, and nothing is stored.
 *
 * Two comparisons, each against the median of earlier complete months (so one unusual month doesn't decide it):
 *   - the last complete month vs the complete months before it;
 *   - this month so far (day 1 to today) vs the same days of the complete months before it, never a whole month.
 * A change is reported only when it is at least `minPctChange` % of the median AND at least `minAbsChangeCents`.
 */
export const SPENDING_RULES = {
  /** Percentage change from the median (inclusive). */
  minPctChange: 25,
  /** Absolute change from the median, in cents (inclusive): $50.00. */
  minAbsChangeCents: 5000,
  /** Earlier complete months needed before any comparison is made. */
  minHistoryMonths: 3,
  /** Earlier complete months used at most (the most recent ones). */
  maxHistoryMonths: 6,
  /** Days of the current month that must have passed before it is compared at all. */
  minElapsedDays: 7,
  /** Changes listed at most per currency (the largest); the rest are counted, not listed. */
  maxShown: 6,
} as const;
export type SpendingRules = { [K in keyof typeof SPENDING_RULES]: number };

export const SPENDING_TITLE = 'Spending changes';
export const SPENDING_INTRO = 'Compares your recorded spending with the median of earlier complete months. Only what you have recorded or imported is counted: expenses minus refunds; transfers and card payments are never spending.';
export const SPENDING_INSUFFICIENT_TITLE = 'Not enough history to compare yet';
export const SPENDING_INSUFFICIENT = (months: number) =>
  `Clarity needs ${SPENDING_RULES.minHistoryMonths} earlier complete months of recorded transactions before it compares spending. ${months === 0 ? 'There isn’t a complete month on record yet.' : `There ${months === 1 ? 'is 1 complete month' : `are ${months} complete months`} on record so far.`}`;
export const SPENDING_NONE_TITLE = 'No large changes in recorded spending';
export const SPENDING_NONE = `Nothing changed by both ${SPENDING_RULES.minPctChange}% and ${formatCents(SPENDING_RULES.minAbsChangeCents, 'USD')} or more from its usual (median) level.`;
export const SPENDING_MORE = (n: number) => `${n} smaller change${n === 1 ? '' : 's'} not listed.`;

const monthOf = (d: ISODate) => d.slice(0, 7);
const ym = (m: string) => ({ y: Number(m.slice(0, 4)), m: Number(m.slice(5, 7)) });
const prevMonth = (m: string) => { const { y, m: mm } = ym(m); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; };
const lastDay = (m: string) => { const { y, m: mm } = ym(m); return daysInMonth(y, mm); };
const monthLabel = (m: string) => `${monthNameLong(ym(m).m)} ${ym(m).y}`;
const monthShort = (m: string) => `${monthNameShort(ym(m).m)} ${ym(m).y}`;
const dayOf = (m: string, d: number) => `${m}-${String(Math.min(d, lastDay(m))).padStart(2, '0')}` as ISODate;

/** Median of integer cents; for an even count, the lower-rounded mean of the middle two (integers only). */
export function medianCents(values: readonly Cents[]): Cents {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : Math.floor((s[mid - 1]! + s[mid]!) / 2);
}

/** Does a change from `median` to `current` pass both thresholds? A rise from $0 passes the percentage test. */
export function isMeaningfulChange(current: Cents, median: Cents, rules: SpendingRules = SPENDING_RULES): boolean {
  const change = Math.abs(current - median);
  if (change < rules.minAbsChangeCents) return false;
  if (median === 0) return true;
  return change * 100 >= rules.minPctChange * median;
}

export type SpendingGroupKind = 'total' | 'category' | 'merchant';
export interface SpendingEvidence { transactionId: ID; date: ISODate; dateText: string; label: string; amountText: string; accountName: string }

export interface SpendingCard {
  id: string;
  currency: CurrencyCode;
  currencyNote?: string;
  comparison: 'month' | 'month_to_date';
  group: SpendingGroupKind;
  groupLabel: string;
  title: string;
  direction: 'up' | 'down';
  /** e.g. "October 2026" or "Nov 1–13, 2026". */
  periodText: string;
  amountText: string;
  medianText: string;
  changeText: string;
  /** Whole percent, or null when the median is $0 (new spending). */
  pct: number | null;
  sentence: string;
  /** The earlier months' recorded amounts the median is taken from (same days for this month so far). */
  history: { label: string; amountText: string }[];
  historyText: string;
  /** Transactions behind the compared period's amount (for a category, the split part in that category). */
  evidence: SpendingEvidence[];
  transactions: { from: ISODate; to: ISODate; category?: string; q?: string };
  changeCents: Cents;
}

export interface SpendingView {
  state: 'insufficient_history' | 'none' | 'ready';
  cards: SpendingCard[];
  /** Changes beyond `maxShown` (per currency), counted not listed. */
  moreCount: number;
  dismissedCount: number;
  /** What was compared, in words (also shown when nothing changed). */
  checked: string[];
  /** Complete months on record in the currency with the most (for the insufficient-history message). */
  completeMonths: number;
}

export interface SpendingInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[];
  categories: readonly Pick<Category, 'id' | 'name'>[];
  today: ISODate;
  baseCurrency: CurrencyCode;
}

interface Window { kind: 'month' | 'month_to_date'; target: { from: ISODate; to: ISODate; label: string }; history: { month: string; from: ISODate; to: ISODate }[] }

function windows(txs: readonly Transaction[], today: ISODate, rules: SpendingRules): { list: Window[]; complete: number } {
  if (txs.length === 0) return { list: [], complete: 0 };
  const first = txs.reduce((m, t) => (t.date < m ? t.date : m), txs[0]!.date);
  // a month counts only if records cover all of it: from its 1st, or the first record falls on the 1st
  const firstMonth = first.endsWith('-01') ? monthOf(first) : (() => { const { y, m } = ym(monthOf(first)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; })();
  const current = monthOf(today);
  const before = (m: string) => { const out: string[] = []; for (let x = prevMonth(m); x >= firstMonth && out.length < rules.maxHistoryMonths; x = prevMonth(x)) out.push(x); return out.reverse(); };
  let complete = 0;
  for (let x = prevMonth(current); x >= firstMonth; x = prevMonth(x)) complete++;
  const list: Window[] = [];
  const last = prevMonth(current);
  if (last >= firstMonth) {
    const h = before(last);
    if (h.length >= rules.minHistoryMonths) list.push({ kind: 'month', target: { from: `${last}-01`, to: dayOf(last, 31), label: monthLabel(last) }, history: h.map((m) => ({ month: m, from: `${m}-01`, to: dayOf(m, 31) })) });
  }
  const elapsed = Number(today.slice(8, 10));
  if (elapsed >= rules.minElapsedDays && elapsed < lastDay(current)) {
    const h = before(current);
    const { y, m } = ym(current);
    if (h.length >= rules.minHistoryMonths) list.push({ kind: 'month_to_date', target: { from: `${current}-01`, to: today, label: `${monthNameShort(m)} 1–${elapsed}, ${y}` }, history: h.map((x) => ({ month: x, from: `${x}-01`, to: dayOf(x, elapsed) })) });
  }
  return { list, complete };
}

/** The changes in recorded spending, largest first; `dismissed` holds ids hidden for this session. */
export function buildSpendingView(input: SpendingInput, dismissed: ReadonlySet<string> = new Set(), rules: SpendingRules = SPENDING_RULES): SpendingView {
  const curOf = new Map(input.accounts.map((a) => [a.id, a.currency] as const));
  const accountName = (id: ID) => input.accounts.find((a) => a.id === id)?.name ?? 'Account';
  const catName = new Map(input.categories.map((c) => [c.id, c.name] as const));
  const byId = new Map(input.transactions.map((t) => [t.id, t] as const));
  const currencies = [...new Set(input.accounts.map((a) => a.currency))].sort((a, b) => (a === input.baseCurrency ? -1 : b === input.baseCurrency ? 1 : a < b ? -1 : 1));
  const found: SpendingCard[] = [];
  const checked: string[] = [];
  let anyComparison = false;
  let completeMonths = 0;

  for (const cur of currencies) {
    // recorded spending in this currency only, up to today
    const txs = input.transactions.filter((t) => curOf.get(t.accountId) === cur && t.date <= input.today);
    const spend = txs.filter((t) => t.kind === 'expense' || t.kind === 'refund');
    const { list, complete } = windows(txs, input.today, rules);
    completeMonths = Math.max(completeMonths, complete);
    if (list.length === 0) continue;
    anyComparison = true;
    const money = (c: Cents) => formatCents(c, cur);
    // a refund counts against the payee of the purchase it refunds, when known
    const payeeKey = (t: Transaction) => merchantKey((t.refundOfId ? byId.get(t.refundOfId)?.merchant : undefined) ?? t.merchant);
    const payees = new Map<string, string>();
    for (const t of spend) { const k = payeeKey(t); if (k && t.kind === 'expense') payees.set(k, t.merchant); }
    const categories = new Set<ID | null>();
    for (const t of spend) { if (t.splits?.length) for (const s of t.splits) categories.add(s.categoryId); else categories.add(t.categoryId); }

    type Group = { kind: SpendingGroupKind; key: string; label: string; title: string; amount: (from: ISODate, to: ISODate) => Cents; evidence: (from: ISODate, to: ISODate) => SpendingEvidence[]; link: { category?: string; q?: string } };
    const ev = (t: Transaction, cents: Cents): SpendingEvidence => ({ transactionId: t.id, date: t.date, dateText: formatShortDate(t.date), label: t.merchant || (t.kind === 'refund' ? 'Refund' : 'Purchase'), amountText: formatCents(-cents, cur, { sign: 'always' }), accountName: accountName(t.accountId) });
    const inRange = (t: Transaction, from: ISODate, to: ISODate) => t.date >= from && t.date <= to;
    const byDate = (a: SpendingEvidence, b: SpendingEvidence) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.transactionId < b.transactionId ? -1 : 1);
    const groups: Group[] = [
      { kind: 'total', key: 'all', label: 'All spending', title: cur === input.baseCurrency ? 'All recorded spending' : `All recorded spending in ${cur}`, amount: (f, t) => periodTotals(txs, f, t).spendingCents, evidence: (f, to) => spend.filter((t) => inRange(t, f, to)).map((t) => ev(t, -t.amountCents)).sort(byDate), link: {} },
      ...[...categories].map((id): Group => ({
        kind: 'category', key: id ?? 'none', label: 'Category', title: id === null ? 'Uncategorized' : catName.get(id) ?? 'Unknown category',
        amount: (f, t) => spendingByCategory(txs, f, t).get(id) ?? 0,
        evidence: (f, to) => spend.filter((t) => inRange(t, f, to)).flatMap((t) => (t.splits?.length ? t.splits.filter((s) => s.categoryId === id).map((s) => ev(t, -s.amountCents)) : t.categoryId === id ? [ev(t, -t.amountCents)] : [])).sort(byDate),
        link: { category: id ?? '__none' },
      })),
      ...[...payees].map(([k, name]): Group => {
        const mine = spend.filter((t) => payeeKey(t) === k);
        return { kind: 'merchant', key: k, label: 'Payee', title: name, amount: (f, t) => periodTotals(mine, f, t).spendingCents, evidence: (f, to) => mine.filter((t) => inRange(t, f, to)).map((t) => ev(t, -t.amountCents)).sort(byDate), link: { q: name } };
      }),
    ];

    for (const w of list) {
      checked.push(w.kind === 'month'
        ? `${w.target.label}${cur === input.baseCurrency ? '' : ` (${cur})`} compared with ${w.history.length} complete months before it (${monthShort(w.history[0]!.month)} – ${monthShort(w.history.at(-1)!.month)}).`
        : `${w.target.label}${cur === input.baseCurrency ? '' : ` (${cur})`} compared with the same days of ${w.history.length} complete months before it (${monthShort(w.history[0]!.month)} – ${monthShort(w.history.at(-1)!.month)}).`);
      for (const g of groups) {
        const current = g.amount(w.target.from, w.target.to);
        const past = w.history.map((h) => g.amount(h.from, h.to));
        // refunds larger than purchases leave a negative amount: nothing meaningful to compare
        if (current < 0 || past.some((p) => p < 0)) continue;
        const median = medianCents(past);
        if (!isMeaningfulChange(current, median, rules)) continue;
        const change = current - median;
        const pct = median > 0 ? Math.round((Math.abs(change) * 100) / median) : null;
        const dir = change > 0 ? 'up' : 'down';
        const range = `${monthShort(w.history[0]!.month)} – ${monthShort(w.history.at(-1)!.month)}`;
        const historyText = w.kind === 'month' ? `median of ${w.history.length} complete months, ${range}` : `median of the same days in ${w.history.length} complete months, ${range}`;
        const what = g.kind === 'total' ? 'All recorded spending' : g.kind === 'merchant' ? `Recorded spending with ${g.title}` : g.key === 'none' ? 'Uncategorized recorded spending' : `Recorded spending in ${g.title}`;
        const changeText = `${formatCents(change, cur, { sign: 'always' })}${pct === null ? '' : ` (${dir === 'up' ? '+' : '−'}${pct}%)`}`;
        found.push({
          id: `spending:${cur}:${w.kind}:${g.kind}:${g.key}`,
          currency: cur,
          ...(cur !== input.baseCurrency ? { currencyNote: `Amounts in ${cur}` } : {}),
          comparison: w.kind, group: g.kind, groupLabel: g.label, title: g.title, direction: dir,
          periodText: w.target.label,
          amountText: money(current), medianText: money(median), changeText, pct,
          sentence: `${what} in ${w.target.label} was ${money(current)}, ${money(Math.abs(change))} ${pct === null ? '' : `(${pct}%) `}${dir === 'up' ? 'more' : 'less'} than the ${historyText} (${money(median)}).`,
          history: w.history.map((h, i) => ({ label: w.kind === 'month' ? monthShort(h.month) : `${monthNameShort(ym(h.month).m)} 1–${Number(h.to.slice(8, 10))}, ${ym(h.month).y}`, amountText: money(past[i]!) })),
          historyText,
          evidence: g.evidence(w.target.from, w.target.to),
          transactions: { from: w.target.from, to: w.target.to, ...g.link },
          changeCents: change,
        });
      }
    }
  }

  // A payee or category whose figures are the same as a broader change already listed (same currency and period) adds
  // nothing: keep the broader one. Then, per currency (base first; currencies are never ranked against each other),
  // the largest changes first, at most `maxShown`.
  const order = { total: 0, category: 1, merchant: 2 } as const;
  found.sort((a, b) => order[a.group] - order[b.group]);
  const kept: SpendingCard[] = [];
  for (const c of found) if (!kept.some((k) => k.currency === c.currency && k.comparison === c.comparison && k.amountText === c.amountText && k.medianText === c.medianText)) kept.push(c);
  let moreCount = 0;
  const cards: SpendingCard[] = [];
  for (const cur of currencies) {
    const mine = kept.filter((c) => c.currency === cur && !dismissed.has(c.id))
      .sort((a, b) => Math.abs(b.changeCents) - Math.abs(a.changeCents) || order[a.group] - order[b.group] || (a.id < b.id ? -1 : 1));
    cards.push(...mine.slice(0, rules.maxShown));
    moreCount += Math.max(0, mine.length - rules.maxShown);
  }
  return {
    state: !anyComparison ? 'insufficient_history' : kept.length === 0 ? 'none' : 'ready',
    cards,
    moreCount,
    dismissedCount: kept.filter((c) => dismissed.has(c.id)).length,
    checked,
    completeMonths,
  };
}
