import { merchantKey } from '@clarity/engine';
import { insightResolver, markOf, mtdBand, type InsightMark, type InsightStates } from './state';
import { daysInMonth, formatCents, formatShortDate, monthNameLong, monthNameShort, type Account, type Category, type Cents, type CurrencyCode, type ID, type ISODate, type Transaction, tr, onLocale } from '@clarity/shared';

/**
 * Phase 6D: changes in recorded spending. Every amount is the engine's own reports semantics (`periodTotals`,
 * `spendingByCategory`): expenses minus refunds, splits by category, transfers and balance adjustments never counted.
 * They run on one currency at a time; currencies are never added together or compared. Nothing here changes a record,
 * a budget or a schedule, and nothing is stored.
 *
 * Clarity can't know whether every transaction was recorded: no transactions on a day may be no spending, or missing
 * records. So (coverage fix, 2026-11-17) a comparison only uses what it can see was recorded:
 *   - Accounts are judged one by one. An account counts in a month (or a part of one) only if it has at least one
 *     recorded transaction of any kind in it, and never in its first month of records (even when that starts on the
 *     1st). A month or period with no records is skipped; it is never read as $0 of spending.
 *   - Each comparison uses ONE set of accounts for the period compared and every earlier month it is compared with:
 *     accounts are added oldest first (by first record) while at least `minHistoryMonths` earlier months remain in
 *     which every included account has records. Accounts that would break that are left out and named.
 *   - Earlier months are looked for in the `maxHistoryMonths` calendar months before the period; the ones that can't be
 *     used are named as skipped. The median is taken over the months actually used, from the included accounts only.
 *   - Two comparisons: the last calendar month vs those earlier months; this month so far (day 1 to today, from day
 *     `minElapsedDays`) vs the same days of those months. For a month in progress only increases are reported: missing
 *     recent entries can only make it look lower. The same when an account left out has spending in the compared
 *     period (e.g. a newly added card): that spending isn't compared, so a lower amount could just mean it moved there.
 * A change is reported only when it is at least `minPctChange` % of the median AND at least `minAbsChangeCents`.
 * This is conservative, not proof of complete records: a month with some transactions may still be partly recorded.
 */
export const SPENDING_RULES = {
  /** Percentage change from the median (inclusive). */
  minPctChange: 25,
  /** Absolute change from the median, in cents (inclusive): $50.00. */
  minAbsChangeCents: 5000,
  /** Earlier months with recorded transactions needed before any comparison is made. */
  minHistoryMonths: 3,
  /** Calendar months before the compared period that are looked at (at most this many are used). */
  maxHistoryMonths: 6,
  /** Days of the current month that must have passed before it is compared at all. */
  minElapsedDays: 7,
  /** Changes listed at most per currency (the largest); the rest are counted, not listed. */
  maxShown: 6,
} as const;
export type SpendingRules = { [K in keyof typeof SPENDING_RULES]: number };

const SPENDING_TITLE__ = () => (tr('Spending changes', 'Cambios en los gastos'));
export let SPENDING_TITLE = SPENDING_TITLE__();
const SPENDING_INTRO__ = () => (tr('Compares your recorded spending with the median of earlier months that have recorded transactions. Clarity sees only what you have recorded or imported: it can’t tell a quiet month from one that wasn’t recorded, and it may miss spending that was never entered. Expenses minus refunds; transfers and card payments are never spending.', 'Compara tus gastos registrados con la mediana de meses anteriores que tienen movimientos registrados. Clarity solo ve lo que registraste o importaste: no puede distinguir un mes tranquilo de uno que no se registró, y puede pasar por alto gastos que nunca se ingresaron. Gastos menos reembolsos; las transferencias y los pagos de tarjeta nunca se cuentan.'));
export let SPENDING_INTRO = SPENDING_INTRO__();
const SPENDING_INSUFFICIENT_TITLE__ = () => (tr('Not enough recorded history to compare yet', 'Todavía no hay suficiente historial registrado para comparar'));
export let SPENDING_INSUFFICIENT_TITLE = SPENDING_INSUFFICIENT_TITLE__();
export const SPENDING_INSUFFICIENT = (months: number) =>
  tr(`Clarity compares only months with recorded transactions, and needs ${SPENDING_RULES.minHistoryMonths} earlier months with recorded transactions in the same accounts (not counting each account’s first month of records). ${months === 0 ? 'No account has one yet.' : `The account with the most has ${months} so far.`} A month with no records is skipped, never counted as $0.`, `Clarity solo compara meses con movimientos registrados y necesita ${SPENDING_RULES.minHistoryMonths} meses anteriores con movimientos registrados en las mismas cuentas (sin contar el primer mes de registros de cada cuenta). ${months === 0 ? 'Ninguna cuenta tiene uno todavía.' : `La cuenta con más tiene ${months} hasta ahora.`} Un mes sin registros se omite y nunca se cuenta como $0.`);
const SPENDING_NONE_TITLE__ = () => (tr('No large changes in recorded spending', 'No hay cambios grandes en los gastos registrados'));
export let SPENDING_NONE_TITLE = SPENDING_NONE_TITLE__();
const SPENDING_NONE__ = () => (tr(`Nothing in your recorded transactions changed by both ${SPENDING_RULES.minPctChange}% and ${formatCents(SPENDING_RULES.minAbsChangeCents, 'USD')} or more from its usual (median) level.`, `Nada en tus movimientos registrados cambió a la vez un ${SPENDING_RULES.minPctChange}% y ${formatCents(SPENDING_RULES.minAbsChangeCents, 'USD')} o más respecto a su nivel usual (mediana).`));
export let SPENDING_NONE = SPENDING_NONE__();
export const SPENDING_MORE = (n: number) => tr(`${n} smaller change${n === 1 ? '' : 's'} not listed.`, `${n === 1 ? '1 cambio menor no aparece' : `${n} cambios menores no aparecen`}.`);

const monthOf = (d: ISODate) => d.slice(0, 7);
const ym = (m: string) => ({ y: Number(m.slice(0, 4)), m: Number(m.slice(5, 7)) });
const prevMonth = (m: string) => { const { y, m: mm } = ym(m); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`; };
const lastDay = (m: string) => { const { y, m: mm } = ym(m); return daysInMonth(y, mm); };
const monthLabel = (m: string) => tr(`${monthNameLong(ym(m).m)} ${ym(m).y}`, `${monthNameLong(ym(m).m)} de ${ym(m).y}`);
/** "Nov 1-13, 2026" / "1-13 nov 2026" */
const daysLabel = (m: string, last: number) => tr(`${monthNameShort(ym(m).m)} 1-${last}, ${ym(m).y}`, `1-${last} ${monthNameShort(ym(m).m)} ${ym(m).y}`);
const monthShort = (m: string) => `${monthNameShort(ym(m).m)} ${ym(m).y}`;
const dayOf = (m: string, d: number) => `${m}-${String(Math.min(d, lastDay(m))).padStart(2, '0')}` as ISODate;
const listOf = (xs: readonly string[]) => (xs.length <= 1 ? xs.join('') : tr(`${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`, `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`));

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

export interface SpendingCard extends InsightMark {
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
  /** The earlier months actually used and their recorded amounts (same days for this month so far). */
  history: { label: string; amountText: string }[];
  historyText: string;
  /** The accounts this comparison uses (the same for the period and every earlier month). */
  accountsText: string;
  /** Earlier months looked at but not used, accounts left out, and why only increases are reported, when there are any. */
  skippedText?: string;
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
  /** Keys of the changes hidden now (for "Show dismissed"). */
  dismissedKeys: string[];
  /** What was compared (or why something wasn't), in words. */
  checked: string[];
  /** Earlier months with recorded transactions (excluding its first month) of the account with the most, before this month. */
  monthsWithRecords: number;
}

export interface SpendingInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[];
  categories: readonly Pick<Category, 'id' | 'name'>[];
  today: ISODate;
  baseCurrency: CurrencyCode;
}

export interface Period { month: string; from: ISODate; to: ISODate }
export interface AccountRecords { id: ID; name: string; first: ISODate; firstMonth: string; dates: readonly ISODate[] }
export interface Comparison {
  kind: 'month' | 'month_to_date';
  target: Period & { label: string };
  /** Earlier months used, oldest first. */
  used: Period[];
  /** Earlier months looked at but not used, oldest first. */
  skipped: Period[];
  accounts: AccountRecords[];
  /** Accounts with spending, left out of this comparison. */
  excluded: AccountRecords[];
}

/** Does the account count in this period: records in it, and not its first month of records? */
export const counts = (a: AccountRecords, p: Period) => p.month > a.firstMonth && a.dates.some((d) => d >= p.from && d <= p.to);

/**
 * One comparison's accounts and earlier months: accounts that count in the target period, added oldest first while at
 * least `minHistoryMonths` of the looked-at months remain in which every included account counts. `none` when none qualify.
 */
export function compare(kind: Comparison['kind'], target: Comparison['target'], lookAt: Period[], accounts: AccountRecords[], rules: SpendingRules): Comparison | { kind: Comparison['kind']; target: Comparison['target']; none: true } {
  const candidates = accounts.filter((a) => counts(a, target)).sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.id < b.id ? -1 : 1));
  let chosen: AccountRecords[] = [];
  let months = lookAt;
  for (const a of candidates) {
    const next = months.filter((p) => counts(a, p));
    if (next.length >= rules.minHistoryMonths) { chosen = [...chosen, a]; months = next; }
  }
  if (chosen.length === 0) return { kind, target, none: true };
  const ids = new Set(chosen.map((a) => a.id));
  return { kind, target, used: months, skipped: lookAt.filter((p) => !months.includes(p)), accounts: chosen, excluded: accounts.filter((a) => !ids.has(a.id)) };
}

/**
 * Each account's own records (any kind) in one currency's transactions: the only evidence of which periods it was
 * recorded in. Only accounts with spending (expenses or refunds) are returned: transfer-only accounts never limit a
 * comparison. Shared with Phase 6E (unusual activity).
 */
export function spendingAccountRecords(txs: readonly Transaction[], accountName: (id: ID) => string): AccountRecords[] {
  // Phase 9B (audit H2): one pass, appending to each account's list (it used to copy the growing list for every
  // transaction: quadratic per account). Same lists, same order, same accounts in the same order.
  const records = new Map<ID, ISODate[]>();
  const spenders = new Set<ID>();
  for (const t of txs) {
    const list = records.get(t.accountId);
    if (list) list.push(t.date); else records.set(t.accountId, [t.date]);
    if (t.kind === 'expense' || t.kind === 'refund') spenders.add(t.accountId);
  }
  return [...records].filter(([id]) => spenders.has(id)).map(([id, dates]) => {
    const first = dates.reduce((m, d) => (d < m ? d : m), dates[0]!);
    return { id, name: accountName(id), first, firstMonth: monthOf(first), dates };
  });
}

/** The `count` calendar months before `month`, oldest first, each from its 1st to `to(month)`. */
export function monthsBefore(month: string, count: number, to: (m: string) => ISODate): Period[] {
  const out: Period[] = [];
  for (let x = prevMonth(month), i = 0; i < count; x = prevMonth(x), i++) out.unshift({ month: x, from: `${x}-01`, to: to(x) });
  return out;
}

/** The last calendar month before `current` ('YYYY-MM') as a comparison target. */
export function lastMonthTarget(current: string): Period & { label: string } {
  const last = prevMonth(current);
  return { month: last, from: `${last}-01`, to: dayOf(last, 31), label: monthLabel(last) };
}

export const monthShortLabel = (m: string) => monthShort(m);
export const joinList = listOf;

/**
 * The changes in recorded spending, largest first. `states`: session-dismissed keys or saved dismissals and
 * acknowledgements (Phase 6F). Keys carry the calendar month and whether it is the whole month or the month so far:
 * `spending:<currency>:month|mtd:<YYYY-MM>:<group>:<key>`. Fingerprint: the direction, and for the month so far its
 * 25-percentage-point band (`mtdBand`), so a change within the same band doesn't bring a dismissed finding back.
 */
export function buildSpendingView(input: SpendingInput, states: InsightStates = new Set(), rules: SpendingRules = SPENDING_RULES): SpendingView {
  const resolve = insightResolver(states);
  const curOf = new Map(input.accounts.map((a) => [a.id, a.currency] as const));
  const accountName = (id: ID) => input.accounts.find((a) => a.id === id)?.name ?? tr('Account', 'Cuenta');
  const catName = new Map(input.categories.map((c) => [c.id, c.name] as const));
  const byId = new Map(input.transactions.map((t) => [t.id, t] as const));
  const currencies = [...new Set(input.accounts.map((a) => a.currency))].sort((a, b) => (a === input.baseCurrency ? -1 : b === input.baseCurrency ? 1 : a < b ? -1 : 1));
  const current = monthOf(input.today);
  const elapsed = Number(input.today.slice(8, 10));
  const found: SpendingCard[] = [];
  const checked: string[] = [];
  let anyComparison = false;
  let monthsWithRecords = 0;

  for (const cur of currencies) {
    const txs = input.transactions.filter((t) => curOf.get(t.accountId) === cur && t.date <= input.today);
    if (txs.length === 0) continue;
    const curTag = cur === input.baseCurrency ? '' : ` (${cur})`;
    const accounts = spendingAccountRecords(txs, accountName);
    for (const a of accounts) monthsWithRecords = Math.max(monthsWithRecords, new Set(a.dates.map(monthOf).filter((m) => m > a.firstMonth && m < current)).size);
    if (accounts.length === 0) continue;
    const lookBack = (m: string, to: (x: string) => ISODate) => monthsBefore(m, rules.maxHistoryMonths, to);
    const last = prevMonth(current);
    const results = [
      compare('month', lastMonthTarget(current), lookBack(last, (x) => dayOf(x, 31)), accounts, rules),
      ...(elapsed >= rules.minElapsedDays && elapsed < lastDay(current)
        ? [compare('month_to_date', { month: current, from: `${current}-01`, to: input.today, label: daysLabel(current, elapsed) }, lookBack(current, (x) => dayOf(x, elapsed)), accounts, rules)]
        : []),
    ];

    for (const r of results) {
      if ('none' in r) {
        checked.push(tr(`${r.target.label}${curTag} not compared: no account has recorded transactions in it and in ${rules.minHistoryMonths} of the ${rules.maxHistoryMonths} months before it (an account’s first month of records doesn’t count).`, `${r.target.label}${curTag} no se comparó: ninguna cuenta tiene movimientos registrados en ese periodo y en ${rules.minHistoryMonths} de los ${rules.maxHistoryMonths} meses anteriores (el primer mes de registros de una cuenta no cuenta).`));
        continue;
      }
      anyComparison = true;
      const w = r;
      const money = (c: Cents) => formatCents(c, cur);
      const usedNames = w.used.map((p) => monthShort(p.month));
      const accountsText = tr(`Accounts compared: ${listOf(w.accounts.map((a) => a.name))}.`, `Cuentas comparadas: ${listOf(w.accounts.map((a) => a.name))}.`);
      const skippedParts = [
        ...(w.skipped.length ? [tr(`Skipped: ${listOf(w.skipped.map((p) => monthShort(p.month)))} (no recorded transactions in these accounts, or an account’s first month of records).`, `Omitidos: ${listOf(w.skipped.map((p) => monthShort(p.month)))} (sin movimientos registrados en estas cuentas, o el primer mes de registros de una cuenta).`)] : []),
        ...(w.excluded.length ? [tr(`Not included: ${listOf(w.excluded.map((a) => a.name))} (no recorded transactions in every period compared, or its first month of records).`, `No incluidas: ${listOf(w.excluded.map((a) => a.name))} (sin movimientos registrados en todos los periodos comparados, o su primer mes de registros).`)] : []),
      ];
      // An account left out that has spending in the compared period: that spending isn't in the comparison, so a lower
      // amount may only mean spending moved to it (e.g. a new card). Only increases are reported then, as for a month in progress.
      const movedTo = w.excluded.filter((a) => txs.some((t) => t.accountId === a.id && (t.kind === 'expense' || t.kind === 'refund') && t.date >= w.target.from && t.date <= w.target.to));
      if (movedTo.length) skippedParts.push(tr(`Only increases are reported: ${listOf(movedTo.map((a) => a.name))} also ${movedTo.length === 1 ? 'has' : 'have'} recorded spending in ${w.target.label} that isn’t part of this comparison, so a lower amount could just mean spending moved there.`, `Solo se informan aumentos: ${listOf(movedTo.map((a) => a.name))} también ${movedTo.length === 1 ? 'tiene' : 'tienen'} gastos registrados en ${w.target.label} que no forman parte de esta comparación, así que un monto menor podría solo significar que el gasto se movió ahí.`));
      const increasesOnly = w.kind === 'month_to_date' || movedTo.length > 0;
      const skippedText = skippedParts.length ? skippedParts.join(' ') : undefined;
      const historyText = w.kind === 'month'
        ? tr(`median of ${w.used.length} earlier months with recorded transactions (${listOf(usedNames)})`, `mediana de ${w.used.length} meses anteriores con movimientos registrados (${listOf(usedNames)})`)
        : tr(`median of the same days in ${w.used.length} earlier months with recorded transactions (${listOf(usedNames)})`, `mediana de los mismos días en ${w.used.length} meses anteriores con movimientos registrados (${listOf(usedNames)})`);
      checked.push(tr(`${w.target.label}${curTag} compared with ${w.kind === 'month' ? '' : 'the same days in '}${w.used.length} earlier months with recorded transactions (${listOf(usedNames)}).${w.kind === 'month_to_date' ? ' A month in progress is checked for increases only.' : ''} ${accountsText}${skippedText ? ` ${skippedText}` : ''}`, `${w.target.label}${curTag} comparado con ${w.kind === 'month' ? '' : 'los mismos días de '}${w.used.length} meses anteriores con movimientos registrados (${listOf(usedNames)}).${w.kind === 'month_to_date' ? ' En un mes en curso solo se revisan aumentos.' : ''} ${accountsText}${skippedText ? ` ${skippedText}` : ''}`));

      // only the included accounts' transactions, for the period and every month used
      const ids = new Set(w.accounts.map((a) => a.id));
      const spend = txs.filter((t) => ids.has(t.accountId) && (t.kind === 'expense' || t.kind === 'refund'));
      // a refund counts against the payee of the purchase it refunds, when known. Phase 9B (audit H2): each key is
      // worked out once per transaction (it used to be recomputed for every payee over every transaction)
      const keyOf = new Map<Transaction, string>();
      for (const t of spend) keyOf.set(t, merchantKey((t.refundOfId ? byId.get(t.refundOfId)?.merchant : undefined) ?? t.merchant));
      // groups in the same order as before (first appearance in the records), so ties keep the same card
      const payees = new Map<string, string>();
      for (const t of spend) { const k = keyOf.get(t)!; if (k && t.kind === 'expense') payees.set(k, t.merchant); }
      const categories = new Set<ID | null>();
      for (const t of spend) { if (t.splits?.length) for (const s of t.splits) categories.add(s.categoryId); else categories.add(t.categoryId); }

      // Phase 9B (audit H2): every amount in ONE pass. The periods compared (the target, then each earlier month used)
      // never overlap, so each transaction falls in at most one; it adds −amount to the total, to its category (split
      // parts to theirs) and to its payee for that period: exactly what periodTotals / spendingByCategory add up (expenses
      // and refunds only; integer cents, so the order of additions can't change a sum). Used to be one scan of every
      // transaction per group and period.
      const periods: Period[] = [w.target, ...w.used];
      const periodIndex = (d: ISODate) => { for (let i = 0; i < periods.length; i++) if (d >= periods[i]!.from && d <= periods[i]!.to) return i; return -1; };
      const totalSums = periods.map(() => 0);
      const catSums = new Map<ID | null, number[]>();
      const paySums = new Map<string, number[]>();
      const inTarget: Transaction[] = [];
      const add = <K,>(m: Map<K, number[]>, k: K, i: number, c: Cents) => { let a = m.get(k); if (!a) { a = periods.map(() => 0); m.set(k, a); } a[i]! += c; };
      for (const t of spend) {
        const i = periodIndex(t.date);
        if (i < 0) continue;
        if (i === 0) inTarget.push(t);
        const c = -t.amountCents;
        totalSums[i]! += c;
        if (t.splits?.length) for (const s of t.splits) add(catSums, s.categoryId, i, -s.amountCents);
        else add(catSums, t.categoryId, i, c);
        add(paySums, keyOf.get(t)!, i, c);
      }
      const zeros = periods.map(() => 0);

      type Group = { kind: SpendingGroupKind; key: string; label: string; title: string; sums: readonly number[]; evidence: () => SpendingEvidence[]; link: { category?: string; q?: string } };
      const ev = (t: Transaction, cents: Cents): SpendingEvidence => ({ transactionId: t.id, date: t.date, dateText: formatShortDate(t.date), label: t.merchant || (t.kind === 'refund' ? tr('Refund', 'Reembolso') : tr('Purchase', 'Compra')), amountText: formatCents(-cents, cur, { sign: 'always' }), accountName: accountName(t.accountId) });
      const byDate = (a: SpendingEvidence, b: SpendingEvidence) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.transactionId < b.transactionId ? -1 : 1);
      const groups: Group[] = [
        { kind: 'total', key: 'all', label: tr('All spending', 'Todos los gastos'), title: cur === input.baseCurrency ? tr('All recorded spending', 'Todos los gastos registrados') : tr(`All recorded spending in ${cur}`, `Todos los gastos registrados en ${cur}`), sums: totalSums, evidence: () => inTarget.map((t) => ev(t, -t.amountCents)).sort(byDate), link: {} },
        ...[...categories].map((id): Group => ({
          kind: 'category', key: id ?? 'none', label: tr('Category', 'Categoría'), title: id === null ? tr('Uncategorized', 'Sin categoría') : catName.get(id) ?? tr('Unknown category', 'Categoría desconocida'),
          sums: catSums.get(id) ?? zeros,
          evidence: () => inTarget.flatMap((t) => (t.splits?.length ? t.splits.filter((s) => s.categoryId === id).map((s) => ev(t, -s.amountCents)) : t.categoryId === id ? [ev(t, -t.amountCents)] : [])).sort(byDate),
          link: { category: id ?? '__none' },
        })),
        ...[...payees].map(([k, name]): Group => ({ kind: 'merchant', key: k, label: tr('Payee', 'Beneficiario'), title: name, sums: paySums.get(k) ?? zeros, evidence: () => inTarget.filter((t) => keyOf.get(t) === k).map((t) => ev(t, -t.amountCents)).sort(byDate), link: { q: name } })),
      ];

      for (const g of groups) {
        const currentCents = g.sums[0]!;
        // a category or payee absent in a month counts as $0 there only because every included account has records in it
        const past = g.sums.slice(1);
        // refunds larger than purchases leave a negative amount: nothing meaningful to compare
        if (currentCents < 0 || past.some((p) => p < 0)) continue;
        const median = medianCents(past);
        if (!isMeaningfulChange(currentCents, median, rules)) continue;
        const change = currentCents - median;
        // a month in progress may simply not be fully entered yet, and spending in a left-out account isn't counted:
        // in either case never claim it is lower than usual
        if (increasesOnly && change < 0) continue;
        const pct = median > 0 ? Math.round((Math.abs(change) * 100) / median) : null;
        const dir = change > 0 ? 'up' : 'down';
        const what = g.kind === 'total' ? tr('All recorded spending', 'Todos los gastos registrados') : g.kind === 'merchant' ? tr(`Recorded spending with ${g.title}`, `Gastos registrados con ${g.title}`) : g.key === 'none' ? tr('Uncategorized recorded spending', 'Gastos registrados sin categoría') : tr(`Recorded spending in ${g.title}`, `Gastos registrados en ${g.title}`);
        const changeText = `${formatCents(change, cur, { sign: 'always' })}${pct === null ? '' : ` (${dir === 'up' ? '+' : '−'}${pct}%)`}`;
        const key = `spending:${cur}:${w.kind === 'month' ? 'month' : 'mtd'}:${w.target.month}:${g.kind}:${g.key}`;
        const evidence = g.evidence();
        const { hidden: _h, ...mark } = markOf(resolve, key, w.kind === 'month' ? dir : `${dir}|${mtdBand(change, median)}`, evidence.map((e) => e.transactionId), w.target.month);
        found.push({
          ...mark,
          id: key,
          currency: cur,
          ...(cur !== input.baseCurrency ? { currencyNote: tr(`Amounts in ${cur}`, `Montos en ${cur}`) } : {}),
          comparison: w.kind, group: g.kind, groupLabel: g.label, title: g.title, direction: dir,
          periodText: w.target.label,
          amountText: money(currentCents), medianText: money(median), changeText, pct,
          sentence: tr(`${what} in ${w.target.label} was ${money(currentCents)}, ${money(Math.abs(change))} ${pct === null ? '' : `(${pct}%) `}${dir === 'up' ? 'more' : 'less'} than the ${historyText}: ${money(median)}.`, `${what} en ${w.target.label} fue ${money(currentCents)}, ${money(Math.abs(change))} ${pct === null ? '' : `(${pct}%) `}${dir === 'up' ? 'más' : 'menos'} que la ${historyText}: ${money(median)}.`),
          history: w.used.map((h, i) => ({ label: w.kind === 'month' ? monthShort(h.month) : daysLabel(h.month, Number(h.to.slice(8, 10))), amountText: money(past[i]!) })),
          historyText,
          accountsText,
          ...(skippedText ? { skippedText } : {}),
          evidence,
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
    const mine = kept.filter((c) => c.currency === cur && !resolve(c.id, c.fingerprint).hidden)
      .sort((a, b) => Math.abs(b.changeCents) - Math.abs(a.changeCents) || order[a.group] - order[b.group] || (a.id < b.id ? -1 : 1));
    cards.push(...mine.slice(0, rules.maxShown));
    moreCount += Math.max(0, mine.length - rules.maxShown);
  }
  return {
    state: !anyComparison ? 'insufficient_history' : kept.length === 0 ? 'none' : 'ready',
    cards,
    moreCount,
    dismissedCount: kept.filter((c) => resolve(c.id, c.fingerprint).hidden).length,
    dismissedKeys: kept.filter((c) => resolve(c.id, c.fingerprint).hidden).map((c) => c.id),
    checked,
    monthsWithRecords,
  };
}

/**
 * Phase 9B (audit H2): the same view, computed once per set of records. Keyed on the IDENTITY of the records arrays
 * (a saved change always makes new arrays, so a cached view can never outlive the records it was made from, and two
 * workspaces never share an entry), plus today, the base currency, the dismissal/acknowledgement states object and the
 * rules. Used by the Insights screens and Ask, so a question asked after opening Insights reuses that result. At most a
 * few entries per records array; entries go with their arrays (WeakMap).
 */
type CacheEntry = { input: SpendingInput; states: InsightStates; rules: SpendingRules; view: SpendingView };
const viewCache = new WeakMap<readonly Transaction[], CacheEntry[]>();
const CACHE_PER_RECORDS = 4;
export function spendingViewCached(input: SpendingInput, states: InsightStates = new Set(), rules: SpendingRules = SPENDING_RULES): SpendingView {
  const list = viewCache.get(input.transactions) ?? [];
  const hit = list.find((e) => e.input.accounts === input.accounts && e.input.categories === input.categories && e.input.today === input.today && e.input.baseCurrency === input.baseCurrency && e.states === states && e.rules === rules);
  if (hit) return hit.view;
  const view = buildSpendingView(input, states, rules);
  viewCache.set(input.transactions, [{ input, states, rules, view }, ...list].slice(0, CACHE_PER_RECORDS));
  return view;
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  SPENDING_TITLE = SPENDING_TITLE__();
  SPENDING_INTRO = SPENDING_INTRO__();
  SPENDING_INSUFFICIENT_TITLE = SPENDING_INSUFFICIENT_TITLE__();
  SPENDING_NONE_TITLE = SPENDING_NONE_TITLE__();
  SPENDING_NONE = SPENDING_NONE__();
});
