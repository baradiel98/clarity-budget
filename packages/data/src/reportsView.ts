import { budgetSummary, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, monthlySeries, monthsEnding, spendingByCategory, type BudgetRow, type BudgetSummary, type MonthPoint } from '@clarity/engine';
import { daysInMonth, endOfMonth, minISO, parseISO, type Category, type ISODate, type WorkspaceData } from '@clarity/shared';

/**
 * Phase 8G: what the Budget and Reports screens show, derived once for both apps (web and mobile), so the two cannot
 * drift apart. Every amount comes from the engine (`budgetSummary`, `monthlySeries`, `spendingByCategory`), limited to
 * the base currency's accounts (Phase 8A: other currencies are named in a note, never added or converted). This module
 * adds only presentation facts: grouping, ordering, whole-number percentages for bars, and the screens' wording.
 */

export const BUDGET_UI = {
  title: 'Budget',
  intro: 'A monthly amount for each category you want to keep an eye on. Budgets repeat every month.',
  noBudgets: 'No budgets set yet',
  allWithin: 'Every budgeted category is within its amount',
  over: (n: number) => `${n} ${n === 1 ? 'category is' : 'categories are'} over budget`,
  monthMark: (pct: number) => `The small mark shows how far through the month you are (${pct}%).`,
  notBudgeted: 'Not budgeted',
  /** Phase 8G, mobile: how to set one (the web says to type in the Budget column). */
  howToMobile: 'Tap a category to set a monthly amount. Leave it empty for categories you don’t want to track.',
  uncategorized: 'Uncategorized spending',
} as const;

export const REPORTS_UI = {
  title: 'Reports',
  // Phase 8G: the refund rule (engine `periodTotals`) is now said on the screen; it was already how spending was counted
  intro: 'What you recorded: income, spending and where it went. Spending is purchases minus refunds. Transfers between your accounts are never counted.',
  empty: 'Nothing to report yet',
  emptyCurrency: (currency: string) => `No ${currency} activity to report`,
  emptyHint: 'Reports appear once you add or import transactions.',
  noSpending: 'No spending recorded in this month.',
} as const;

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
    m.set(c.id, i % 8);
    i++;
  }
  return m;
}

const pctOf = (part: number, whole: number) => Math.min(100, Math.round((Math.max(0, part) * 100) / whole));

export interface BudgetView {
  month: string;
  from: ISODate;
  to: ISODate;
  isCurrent: boolean;
  summary: BudgetSummary;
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
  const b = budgetSummary(data.categories, data.transactions, from, to, ids);
  const groups = new Map<string, BudgetRow[]>();
  for (const r of b.rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  const isCurrent = month === today.slice(0, 7);
  const { y, m, d } = parseISO(isCurrent ? today : to);
  const anyBudget = b.rows.some((r) => r.budgetCents !== null);
  return {
    month, from, to, isCurrent, summary: b,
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
  cents: number;
  /** Share of the month's categorized spending, whole percent. */
  pct: number;
  /** Bar length relative to the largest category (0–100, not rounded). */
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
  categories: ReportCategoryRow[];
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
  const rows = [...spendingByCategory(data.transactions, from, to, ids)].filter(([, v]) => v > 0).map(([id, v]) => ({ id, name: id ? names.get(id) ?? 'Unknown category' : 'Uncategorized', cents: v }));
  rows.sort((a, b) => b.cents - a.cents);
  const catTotal = rows.reduce((s, r) => s + r.cents, 0);
  const totals = series.reduce((a, p) => ({ incomeCents: a.incomeCents + p.incomeCents, spendingCents: a.spendingCents + p.spendingCents }), { incomeCents: 0, spendingCents: 0 });
  return {
    months, series, selected,
    selectedPoint: series.find((p) => p.month === selected)!,
    currencyNote: excludedCurrencyNote(excludedCurrencyAccounts(data.accounts, data.transactions, cur, `${months[0]!}-01`, today, 'income_spending'), cur),
    hasAny: series.some((p) => p.count > 0),
    from, to,
    categories: rows.map((r) => ({ ...r, pct: Math.round((r.cents * 100) / catTotal), barPct: (r.cents * 100) / rows[0]!.cents })),
    max: Math.max(1, ...series.map((p) => Math.max(p.incomeCents, p.spendingCents))),
    totals: { ...totals, netCents: totals.incomeCents - totals.spendingCents },
  };
}
