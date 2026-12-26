import { budgetSummary, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, monthlySeries, monthsEnding, spendingByCategory, type BudgetRow, type BudgetSummary, type MonthPoint } from '@clarity/engine';
import { addDays, currencyDecimals, daysInMonth, endOfMonth, formatCents, maxISO, minISO, parseISO, type Category, type ISODate, type WorkspaceData, tr } from '@clarity/shared';

/**
 * Phase 8G: what the Budget and Reports screens show, derived once for both apps (web and mobile), so the two cannot
 * drift apart. Every amount comes from the engine (`budgetSummary`, `monthlySeries`, `spendingByCategory`), limited to
 * the base currency's accounts (Phase 8A: other currencies are named in a note, never added or converted). This module
 * adds only presentation facts: grouping, ordering, whole-number percentages for bars, and the screens' wording.
 */

export const BUDGET_UI = {
  get title() { return tr('Budget', 'Presupuesto'); },
  get intro() { return tr('A monthly amount for each category you want to keep an eye on. Budgets repeat every month.', 'Un monto mensual para cada categoría que quieras vigilar. Los presupuestos se repiten cada mes.'); },
  get noBudgets() { return tr('No budgets set yet', 'Todavía no hay presupuestos'); },
  get allWithin() { return tr('Every budgeted category is within its amount', 'Todas las categorías con presupuesto están dentro de su monto'); },
  over: (n: number) => tr(`${n} ${n === 1 ? 'category is' : 'categories are'} over budget`, `${n} ${n === 1 ? 'categoría se pasó' : 'categorías se pasaron'} del presupuesto`),
  get notBudgeted() { return tr('Not budgeted', 'Sin presupuesto'); },
  /** Phase 8G, mobile: how to set one (the web says to type in the Budget column). */
  get howToMobile() { return tr('Tap a category to set a monthly amount. Leave it empty for categories you don’t want to track.', 'Toca una categoría para ponerle un monto mensual. Déjala vacía si no quieres darle seguimiento.'); },
  get uncategorized() { return tr('Uncategorized spending', 'Gastos sin categoría'); },
  /** Phase 9A: planned (dated after today) is never spent; said wherever it is shown. */
  planned: (amount: string) => tr(`${amount} planned`, `${amount} planeados`),
  plannedTotal: (amount: string) => tr(`Planned later this month: ${amount}, dated after today and not spent yet.`, `Planeado para más adelante este mes: ${amount}, con fecha posterior a hoy y aún sin gastar.`),
  get plannedRule() { return tr('Spent counts recorded transactions dated today or earlier. Planned ones dated later this month are shown separately and aren’t counted until that date.', 'Lo gastado cuenta los movimientos registrados con fecha de hoy o anterior. Los planeados con fecha posterior este mes se muestran aparte y no se cuentan hasta esa fecha.'); },
} as const;

export const REPORTS_UI = {
  get title() { return tr('Reports', 'Reportes'); },
  // Phase 8G: the refund rule (engine `periodTotals`) is now said on the screen; it was already how spending was counted
  get intro() { return tr('What you recorded: income, spending and where it went. Spending is purchases minus refunds. Transfers between your accounts are never counted.', 'Lo que registraste: ingresos, gastos y a dónde se fue el dinero. Los gastos son compras menos reembolsos. Las transferencias entre tus cuentas nunca se cuentan.'); },
  get empty() { return tr('Nothing to report yet', 'Todavía no hay nada que reportar'); },
  emptyCurrency: (currency: string) => tr(`No ${currency} activity to report`, `No hay actividad en ${currency} que reportar`),
  get emptyHint() { return tr('Reports appear once you add or import transactions.', 'Los reportes aparecen cuando agregas o importas movimientos.'); },
  get noSpending() { return tr('No spending recorded in this month.', 'No hay gastos registrados en este mes.'); },
  /** Phase 9A (audit M2): how the category list adds up. */
  get categoryNote() { return tr('Amounts are purchases minus refunds. Shares are of purchases.', 'Los montos son compras menos reembolsos. Los porcentajes son de las compras.'); },
  reconcile: (purchases: string, refunds: string, net: string) => tr(`Purchases ${purchases} − refunds ${refunds} = spending ${net}`, `Compras ${purchases} − reembolsos ${refunds} = gastos ${net}`),
  rowRefunds: (purchases: string, refunds: string) => tr(`Purchases ${purchases} · refunds ${refunds}`, `Compras ${purchases} · reembolsos ${refunds}`),
  pctOfPurchases: (pct: string) => tr(`${pct} of purchases`, `${pct} de las compras`),
  /** Phase 62 (review M11): under the bars, whose own words are whole units. */
  get barsNote() { return tr('Under each month: income, then spending, rounded. Exact amounts are in Month by month below.', 'Debajo de cada mes: ingresos y luego gastos, redondeados. Los montos exactos están en Mes a mes, más abajo.'); },
} as const;

/**
 * Phase 62 (review M11): whole percents that add up to exactly 100. Each share is rounded down, and the points left over
 * go to the shares that lost the most (the larger one first on a tie), so a list never adds up to 98%.
 */
export function wholePercents(cents: readonly number[]): number[] {
  const total = cents.reduce((a, b) => a + b, 0);
  if (total <= 0) return cents.map(() => 0);
  const out = cents.map((c) => Math.floor((c * 100) / total));
  const left = 100 - out.reduce((a, b) => a + b, 0);
  cents.map((c, i) => ({ i, c, lost: (c * 100) % total })).sort((a, b) => b.lost - a.lost || b.c - a.c || a.i - b.i).slice(0, left).forEach((x) => { out[x.i]!++; });
  return out;
}
/** A share as it is shown: a category with money in it is never "0%". */
export const pctText = (pct: number, cents: number) => (pct > 0 || cents <= 0 ? `${pct}%` : '<1%');
/** A bar's figure under it: whole units, and thousands from 10,000 up so that it fits its month ("$12.3k"). */
export function barAmount(cents: number, currency: string): string {
  const unit = 10 ** currencyDecimals(currency), whole = Math.round(Math.abs(cents) / unit), minus = cents < 0 && whole > 0 ? '\u2212' : '';
  const money = (n: number) => formatCents(n * unit, currency, { compact: true });
  if (whole < 10_000) return minus + money(whole);
  const [size, mark] = whole >= 999_500 ? [1_000_000, 'M'] : [1000, 'k'];
  const tenths = whole / size < 99.95 ? Math.round((whole * 10) / size) : Math.round(whole / size) * 10;
  return `${minus}${money(Math.floor(tenths / 10))}${tenths % 10 ? `.${tenths % 10}` : ''}${mark}`;
}

/** 'YYYY-MM' moved by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const idx = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${String(Math.floor(idx / 12)).padStart(4, '0')}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Position of each expense category in the categorical palette (both apps colour categories the same way). */
export function categoryColorIndex(categories: readonly Category[]): Map<string, number> {
  const m = new Map<string, number>();
  let i = 0;
  for (const c of categories) {
    if (c.kind !== 'expense') continue;
    m.set(c.id, i); // Phase 10J: one colour per category (never cycled); see categoryColorFor
    i++;
  }
  return m;
}

const pctOf = (part: number, whole: number) => Math.min(100, Math.round((Math.max(0, part) * 100) / whole));

/**
 * Phase 9A (audit M1): one definition of Spent everywhere. SPENT is what was actually recorded: purchases minus refunds
 * dated today or earlier (posted and pending alike, as before). Transactions dated AFTER today are PLANNED: not spent
 * yet, shown separately and never added to Spent, Left or Over. Both parts are the engine's own `budgetSummary` /
 * `spendingByCategory`, over [month start, today] and [tomorrow, month end]; nothing new is calculated. For a month that
 * has ended, everything is actual. `accountIds`: the currency scope (Phase 8A).
 */
export interface BudgetSplit {
  /** Spent = recorded through min(month end, today). */
  actual: BudgetSummary;
  /** Planned spending per category (null: uncategorized), dated after today within the month. Zero entries left out. */
  plannedByCategory: Map<string | null, number>;
  /** Planned in categories with a budget, and in total. */
  plannedBudgetedCents: number;
  plannedCents: number;
  /** The days each part covers. `plannedFrom` > `to` when nothing in the month is still ahead. */
  actualTo: ISODate;
  plannedFrom: ISODate;
}
export function budgetSplit(categories: readonly Category[], transactions: readonly Parameters<typeof budgetSummary>[1][number][], month: string, today: ISODate, accountIds?: ReadonlySet<string>): BudgetSplit {
  const from = `${month}-01`;
  const to = endOfMonth(from);
  const actualTo = minISO(to, today);
  const plannedFrom = maxISO(from, addDays(today, 1));
  const actual = budgetSummary(categories, transactions, from, actualTo, accountIds);
  const plannedByCategory = new Map<string | null, number>();
  if (plannedFrom <= to) for (const [id, v] of spendingByCategory(transactions, plannedFrom, to, accountIds)) if (v !== 0) plannedByCategory.set(id, v);
  const budgeted = new Set(categories.filter((c) => c.kind === 'expense' && c.budgetCents != null).map((c) => c.id));
  let plannedBudgetedCents = 0;
  let plannedCents = 0;
  for (const [id, v] of plannedByCategory) { plannedCents += v; if (id !== null && budgeted.has(id)) plannedBudgetedCents += v; }
  return { actual, plannedByCategory, plannedBudgetedCents, plannedCents, actualTo, plannedFrom };
}

export interface BudgetView {
  month: string;
  from: ISODate;
  to: ISODate;
  isCurrent: boolean;
  /** Phase 9A: Spent / Left / Over are ACTUAL (recorded through today); see BudgetSplit. */
  summary: BudgetSummary;
  /** Phase 9A: planned spending per category dated after today (not spent yet), and totals. */
  plannedByCategory: Map<string | null, number>;
  plannedBudgetedCents: number;
  plannedCents: number;
  /** Phase 8A: other currencies left out of these totals (null when none had spending this month). */
  currencyNote: string | null;
  groups: [string, BudgetRow[]][];
  anyBudget: boolean;
  /** How far through the month today is (the month's last day for a past month), whole percent. */
  monthPct: number;
  /** Spending in budgeted categories as a share of the budgets, 0–100. */
  totalPct: number;
  /** "N categories are over budget" / "Every budgeted category…" / "No budgets set yet". */
  status: string;
}

/** A row's bar: share of its budget spent (0–100); 100 when over a zero budget; 0 without a budget. */
export function budgetRowPct(r: BudgetRow): number {
  return r.budgetCents && r.budgetCents > 0 ? pctOf(r.spentCents, r.budgetCents) : r.over ? 100 : 0;
}

export function buildBudgetView(data: WorkspaceData, today: ISODate, month: string): BudgetView {
  const cur = data.settings.baseCurrency;
  const from = `${month}-01`;
  const to = endOfMonth(from);
  const ids = currencyAccountIds(data.accounts, cur);
  const split = budgetSplit(data.categories, data.transactions, month, today, ids);
  const b = split.actual;
  const groups = new Map<string, BudgetRow[]>();
  for (const r of b.rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  const isCurrent = month === today.slice(0, 7);
  const { y, m, d } = parseISO(isCurrent ? today : to);
  const anyBudget = b.rows.some((r) => r.budgetCents !== null);
  return {
    month, from, to, isCurrent, summary: b,
    plannedByCategory: split.plannedByCategory, plannedBudgetedCents: split.plannedBudgetedCents, plannedCents: split.plannedCents,
    currencyNote: excludedCurrencyNote(excludedCurrencyAccounts(data.accounts, data.transactions, cur, from, to, 'spending'), cur),
    groups: [...groups],
    anyBudget,
    monthPct: Math.round((d * 100) / daysInMonth(y, m)),
    totalPct: b.budgetedCents > 0 ? pctOf(b.spentBudgetedCents, b.budgetedCents) : 0,
    status: anyBudget ? (b.overCount > 0 ? BUDGET_UI.over(b.overCount) : BUDGET_UI.allWithin) : BUDGET_UI.noBudgets,
  };
}

export interface ReportCategoryRow {
  /** null: uncategorized. */
  id: string | null;
  name: string;
  /** Phase 9A: NET spending = purchases − refunds (the engine's spendingByCategory); can be zero or negative. */
  cents: number;
  /** Phase 9A: purchases (≥ 0) and refunds (≥ 0, the amount given back) in this category in the month. */
  purchasesCents: number;
  refundsCents: number;
  /** Share of the month's PURCHASES, whole percent; null when the month has no purchases. */
  pct: number | null;
  /** Bar length: this category's purchases relative to the largest (0–100, not rounded). */
  barPct: number;
}

export interface ReportsView {
  months: string[];
  series: MonthPoint[];
  currencyNote: string | null;
  /** Any income or spending recorded in these months (in the base currency). */
  hasAny: boolean;
  /** The month whose details are shown ('YYYY-MM'): the picked one if it is in range, else the latest. */
  selected: string;
  selectedPoint: MonthPoint;
  /** The selected month's range, never past today. */
  from: ISODate;
  to: ISODate;
  /** Every category with purchases or refunds in the chosen month (none dropped, whatever the sign of its net). */
  categories: ReportCategoryRow[];
  /** Phase 9A: the list's totals; `netCents` equals `selectedPoint.spendingCents` (asserted by the tests). */
  categoryTotals: { purchasesCents: number; refundsCents: number; netCents: number };
  /** Largest monthly income or spending, for bar heights (at least 1). */
  max: number;
  totals: { incomeCents: number; spendingCents: number; netCents: number };
}

export function buildReportsView(data: WorkspaceData, today: ISODate, spanMonths: number, picked: string | null): ReportsView {
  const cur = data.settings.baseCurrency;
  const months = monthsEnding(today, spanMonths);
  const ids = currencyAccountIds(data.accounts, cur);
  const series = monthlySeries(data.transactions, months, today, ids);
  const selected = picked && months.includes(picked) ? picked : months[months.length - 1]!;
  const from = `${selected}-01`;
  const to = minISO(endOfMonth(from), today);
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  // Phase 9A (audit M2): the engine's spendingByCategory, once for purchases and once for refunds (splits respected
  // in both), so each row shows what makes up its net and the list adds up to the month's spending
  const purchases = spendingByCategory(data.transactions.filter((t) => t.kind === 'expense'), from, to, ids);
  const refunds = spendingByCategory(data.transactions.filter((t) => t.kind === 'refund'), from, to, ids);
  const keys = [...new Set([...purchases.keys(), ...refunds.keys()])].filter((k) => (purchases.get(k) ?? 0) !== 0 || (refunds.get(k) ?? 0) !== 0);
  const rows = keys.map((id) => {
    const p = purchases.get(id) ?? 0;
    const r = 0 - (refunds.get(id) ?? 0); // refunds come back negative (they reduce spending); 0 - x: never −0
    return { id, name: id ? names.get(id) ?? tr('Unknown category', 'Categoría desconocida') : tr('Uncategorized', 'Sin categoría'), cents: p - r, purchasesCents: p, refundsCents: r };
  });
  rows.sort((a, b) => b.purchasesCents - a.purchasesCents || b.cents - a.cents || a.name.localeCompare(b.name));
  const purchasesTotal = rows.reduce((s, r) => s + r.purchasesCents, 0);
  const refundsTotal = rows.reduce((s, r) => s + r.refundsCents, 0);
  const pcts = wholePercents(rows.map((r) => r.purchasesCents));
  const maxPurchases = Math.max(0, ...rows.map((r) => r.purchasesCents));
  const totals = series.reduce((a, p) => ({ incomeCents: a.incomeCents + p.incomeCents, spendingCents: a.spendingCents + p.spendingCents }), { incomeCents: 0, spendingCents: 0 });
  return {
    months, series, selected,
    selectedPoint: series.find((p) => p.month === selected)!,
    currencyNote: excludedCurrencyNote(excludedCurrencyAccounts(data.accounts, data.transactions, cur, `${months[0]!}-01`, today, 'income_spending'), cur),
    hasAny: series.some((p) => p.count > 0),
    from, to,
    categories: rows.map((r, i) => ({ ...r, pct: purchasesTotal > 0 ? pcts[i]! : null, barPct: maxPurchases > 0 ? (r.purchasesCents * 100) / maxPurchases : 0 })),
    categoryTotals: { purchasesCents: purchasesTotal, refundsCents: refundsTotal, netCents: purchasesTotal - refundsTotal },
    max: Math.max(1, ...series.map((p) => Math.max(p.incomeCents, p.spendingCents))),
    totals: { ...totals, netCents: totals.incomeCents - totals.spendingCents },
  };
}

/**
 * Phase 10J: "Spent in the last 7 days" on Home: today and the six days before it, one bar per day stacked by category.
 * Bars are each day's PURCHASES per category (the engine's spendingByCategory over expenses only, splits respected), so
 * every part is ≥ 0; the headline is SPENDING (purchases − refunds, the engine's spendingByCategory over the same 7
 * days), the same rule as Transactions and Reports. Base currency only (Phase 8A). Nothing new is calculated.
 */
export interface WeekDay { date: ISODate; parts: { categoryId: string | null; cents: number }[]; purchasesCents: number }
export interface WeekSpending {
  from: ISODate;
  to: ISODate;
  days: WeekDay[];
  /** Purchases − refunds over the 7 days. */
  spendingCents: number;
  purchasesCents: number;
  /** The amount given back (≥ 0). */
  refundsCents: number;
  /** Largest day's purchases (at least 1), for bar heights. */
  max: number;
  /** The day with the most purchases (the earliest on a tie) and its largest category; null when nothing was bought. */
  topDay: { date: ISODate; cents: number; categoryId: string | null } | null;
}
export function buildWeekSpending(data: WorkspaceData, today: ISODate): WeekSpending {
  const ids = currencyAccountIds(data.accounts, data.settings.baseCurrency);
  const from = addDays(today, -6);
  const expenses = data.transactions.filter((t) => t.kind === 'expense');
  const days: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    const parts = [...spendingByCategory(expenses, date, date, ids)].filter(([, c]) => c !== 0).map(([categoryId, cents]) => ({ categoryId, cents }));
    parts.sort((a, b) => b.cents - a.cents);
    days.push({ date, parts, purchasesCents: parts.reduce((s, p) => s + p.cents, 0) });
  }
  let spendingCents = 0;
  for (const v of spendingByCategory(data.transactions, from, today, ids).values()) spendingCents += v;
  const purchasesCents = days.reduce((s, d) => s + d.purchasesCents, 0);
  let top: WeekDay | null = null;
  for (const d of days) if (d.purchasesCents > 0 && (!top || d.purchasesCents > top.purchasesCents)) top = d;
  return {
    from, to: today, days, spendingCents, purchasesCents, refundsCents: purchasesCents - spendingCents,
    max: Math.max(1, ...days.map((d) => d.purchasesCents)),
    topDay: top ? { date: top.date, cents: top.purchasesCents, categoryId: top.parts[0]!.categoryId } : null,
  };
}

/**
 * Phase 10J: "Where it went" on Budget: the month's recorded purchases by category (dated today or earlier, like Spent),
 * largest first, as shares of purchases (the Reports rule, REPORTS_UI.categoryNote). The centre figure is spending
 * (purchases − refunds), the month's Spending on Transactions and Reports. Base currency only.
 */
export interface SpendingShare {
  from: ISODate;
  to: ISODate;
  slices: { id: string | null; name: string; cents: number; pct: number }[];
  purchasesCents: number;
  refundsCents: number;
  spendingCents: number;
}
export function buildSpendingShare(data: WorkspaceData, today: ISODate, month: string): SpendingShare {
  const ids = currencyAccountIds(data.accounts, data.settings.baseCurrency);
  const from = `${month}-01`;
  const to = minISO(endOfMonth(from), today);
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const purchases = from <= to ? spendingByCategory(data.transactions.filter((t) => t.kind === 'expense'), from, to, ids) : new Map<string | null, number>();
  let spendingCents = 0;
  if (from <= to) for (const v of spendingByCategory(data.transactions, from, to, ids).values()) spendingCents += v;
  const rows = [...purchases].filter(([, c]) => c > 0).map(([id, cents]) => ({ id, name: id ? names.get(id) ?? tr('Unknown category', 'Categoría desconocida') : tr('Uncategorized', 'Sin categoría'), cents }));
  rows.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const purchasesCents = rows.reduce((s, r) => s + r.cents, 0);
  const pcts = wholePercents(rows.map((r) => r.cents));
  return {
    from, to, purchasesCents, spendingCents, refundsCents: purchasesCents - spendingCents,
    slices: rows.map((r, i) => ({ ...r, pct: pcts[i]! })),
  };
}

/**
 * Phase 10M: Budget's ring tabs (the EveryDollar-style Planned / Spent / Left switch). Planned and Left are the budgeted
 * categories' own figures from `buildBudgetView` (budgets, and what is left of each; an overspent one has nothing left);
 * Spent is `buildSpendingShare` (purchases, budgeted or not). Shares are whole percents of the tab's total.
 */
export type BudgetRingTab = 'planned' | 'spent' | 'left';
export interface BudgetRingSlices { tab: BudgetRingTab; totalCents: number; slices: { id: string | null; name: string; cents: number; pct: number }[] }
export function budgetRingSlices(view: BudgetView, share: SpendingShare, tab: BudgetRingTab): BudgetRingSlices {
  if (tab === 'spent') return { tab, totalCents: share.spendingCents, slices: share.slices };
  const rows = view.groups.flatMap(([, r]) => r).filter((r) => r.budgetCents !== null);
  const pick = (r: BudgetRow) => (tab === 'planned' ? r.budgetCents! : Math.max(0, r.remainingCents ?? 0));
  const list = rows.map((r) => ({ id: r.categoryId, name: r.name, cents: pick(r) })).filter((r) => r.cents > 0).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const total = list.reduce((s, r) => s + r.cents, 0);
  const pcts = wholePercents(list.map((r) => r.cents));
  return { tab, totalCents: total, slices: list.map((r, i) => ({ ...r, pct: pcts[i]! })) };
}
