import { describe, expect, it } from 'vitest';
import { budgetSummary, currencyAccountIds, monthlySeries, monthsEnding } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import { BUDGET_UI, budgetRowPct, buildBudgetView, buildDemoWorkspace, buildReportsView, categoryColorIndex, REPORTS_UI, shiftMonth } from '../src';
import { buildMixedCurrencyWorkspace, MIXED, MIXED_TODAY } from './fixtures/mixed-currency';

/**
 * Phase 8G: the shared Budget and Reports views (web and mobile). Amounts are the engine's; the expected values are the
 * hand-calculated ones in fixtures/mixed-currency.ts (USD base, EUR accounts with activity in the same months), and the
 * percentages below are worked out by hand from them.
 */
const data = buildMixedCurrencyWorkspace();
const EUR_NOTE = 'Not included: 1 EUR account. Amounts in other currencies aren’t converted or added to USD totals.';
const withBudget = (d: WorkspaceData, id: string, cents: number | null): WorkspaceData => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, budgetCents: cents } : c)) });

describe('Budget view', () => {
  it('Nov 19 (current month): USD only, EUR named; Spent is recorded through today, the Nov 25 purchase is Planned', () => {
    const v = buildBudgetView(data, MIXED_TODAY, '2026-11');
    expect([v.from, v.to, v.isCurrent]).toEqual(['2026-11-01', '2026-11-30', true]);
    // Phase 9A (audit M1): spent groceries 160.00 + dining 75.00 = 235.00 of 500.00 → 265.00 left (before 9A the planned
    // Nov 25 groceries were counted as spent: 305.00, 195.00 left: MIXED.usd.budget, the engine's whole-month figure)
    expect({ budgetedCents: v.summary.budgetedCents, spentBudgetedCents: v.summary.spentBudgetedCents, remainingCents: v.summary.remainingCents }).toEqual({ budgetedCents: 50000, spentBudgetedCents: 23500, remainingCents: 26500 });
    expect(v.summary).toEqual(budgetSummary(data.categories, data.transactions, '2026-11-01', MIXED_TODAY, currencyAccountIds(data.accounts, 'USD'))); // the engine's, through today
    expect([...v.plannedByCategory]).toEqual([['cat_groceries', 7000]]);
    expect([v.plannedBudgetedCents, v.plannedCents]).toEqual([7000, 7000]);
    // actual + planned = the engine's whole month (nothing lost, nothing counted twice)
    expect(v.summary.spentBudgetedCents + v.plannedBudgetedCents).toBe(MIXED.usd.budget.spentBudgetedCents);
    expect(v.currencyNote).toBe(EUR_NOTE);
    expect(v.totalPct).toBe(47); // 235 / 500 = 47%
    expect(v.monthPct).toBe(63); // day 19 of 30 = 63.3%
    expect(v.status).toBe(BUDGET_UI.allWithin);
    const row = (id: string) => v.summary.rows.find((r) => r.categoryId === id)!;
    expect(budgetRowPct(row('cat_groceries'))).toBe(40); // 160 / 400
    expect(budgetRowPct(row('cat_dining'))).toBe(75); // 75 / 100
    // every row sits in its category group, in the categories' order
    expect(v.groups.flatMap(([, rows]) => rows)).toEqual(v.summary.rows);
    expect(v.groups.every(([g, rows]) => rows.every((r) => r.group === g))).toBe(true);
  });

  it('a past month: the mark is at the month’s end (100%); months move across a year boundary', () => {
    const v = buildBudgetView(data, MIXED_TODAY, '2026-10');
    expect([v.isCurrent, v.monthPct, v.to]).toEqual([false, 100, '2026-10-31']);
    expect([shiftMonth('2026-01', -1), shiftMonth('2026-12', 1), shiftMonth('2026-11', -1)]).toEqual(['2025-12', '2027-01', '2026-10']);
  });

  it('over budget: dining budget $50.00 against $75.00 spent → over by $25.00, one category over; bar full', () => {
    const v = buildBudgetView(withBudget(data, 'cat_dining', 5000), MIXED_TODAY, '2026-11');
    const dining = v.summary.rows.find((r) => r.categoryId === 'cat_dining')!;
    expect([dining.remainingCents, dining.over, budgetRowPct(dining)]).toEqual([-2500, true, 100]);
    expect(v.status).toBe('1 category is over budget');
    expect(v.totalPct).toBe(52); // 235 / 450 = 52.2%
  });

  it('a zero budget with spending is over (bar full); a refund larger than spending leaves the bar empty', () => {
    expect(budgetRowPct({ categoryId: 'x', name: 'x', group: 'g', icon: 'tag', budgetCents: 0, spentCents: 100, remainingCents: -100, over: true })).toBe(100);
    expect(budgetRowPct({ categoryId: 'x', name: 'x', group: 'g', icon: 'tag', budgetCents: 1000, spentCents: -300, remainingCents: 1300, over: false })).toBe(0);
    expect(budgetRowPct({ categoryId: 'x', name: 'x', group: 'g', icon: 'tag', budgetCents: null, spentCents: 500, remainingCents: null, over: false })).toBe(0);
  });

  it('no budgets: says so; nothing in another currency → no note', () => {
    const none = withBudget(withBudget(data, 'cat_groceries', null), 'cat_dining', null);
    const v = buildBudgetView(none, MIXED_TODAY, '2026-11');
    expect([v.anyBudget, v.totalPct, v.status]).toEqual([false, 0, BUDGET_UI.noBudgets]);
    expect(buildBudgetView(buildDemoWorkspace('2026-11-19', Date.UTC(2026, 10, 19)), '2026-11-19', '2026-11').currencyNote).toBeNull();
  });
});

describe('Reports view', () => {
  it('6 months to Nov 19: USD only; Nov selected; categories, shares and totals', () => {
    const v = buildReportsView(data, MIXED_TODAY, 6, null);
    expect(v.months).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(v.series).toEqual(monthlySeries(data.transactions, monthsEnding(MIXED_TODAY, 6), MIXED_TODAY, currencyAccountIds(data.accounts, 'USD')));
    expect(v.selected).toBe('2026-11');
    expect(v.selectedPoint).toEqual({ month: '2026-11', ...MIXED.usd.nov });
    expect([v.from, v.to]).toEqual(['2026-11-01', MIXED_TODAY]); // never past today (the planned Nov 25 purchase isn't counted)
    expect(v.currencyNote).toBe(EUR_NOTE);
    // Nov: groceries net 160.00 (purchases 120 + 60 = 180.00, refund 20.00) and dining 75.00. Phase 9A (audit M2): shares
    // are of purchases, 180 / 255 = 70.6% → 71% and 75 / 255 = 29.4% → 29% (before 9A: of net, 68% and 32%); bars by purchases
    expect(v.categories.map((r) => [r.id, r.cents, r.purchasesCents, r.refundsCents, r.pct])).toEqual([['cat_groceries', 16000, 18000, 2000, 71], ['cat_dining', 7500, 7500, 0, 29]]);
    expect(v.categories.map((r) => r.barPct.toFixed(2))).toEqual(['100.00', '41.67']);
    expect(v.categoryTotals).toEqual({ purchasesCents: 25500, refundsCents: 2000, netCents: 23500 });
    // totals: Oct 1,000.00 / 80.00 and Nov 2,000.00 / 235.00 (no USD activity Jun–Sep)
    expect(v.totals).toEqual({ incomeCents: 300000, spendingCents: 31500, netCents: 268500 });
    expect([v.hasAny, v.max]).toEqual([true, 200000]);
  });

  it('a picked month inside the range is shown; one outside it falls back to the latest month', () => {
    expect(buildReportsView(data, MIXED_TODAY, 6, '2026-10').selectedPoint).toEqual({ month: '2026-10', ...MIXED.usd.oct });
    expect(buildReportsView(data, MIXED_TODAY, 6, '2026-10').to).toBe('2026-10-31');
    expect(buildReportsView(data, MIXED_TODAY, 6, '2025-01').selected).toBe('2026-11');
    expect(buildReportsView(data, MIXED_TODAY, 12, null).months).toHaveLength(12);
  });

  it('nothing recorded: hasAny is false, no categories, bars have a non-zero scale', () => {
    const empty = { ...data, transactions: [] };
    const v = buildReportsView(empty, MIXED_TODAY, 6, null);
    expect([v.hasAny, v.categories, v.max, v.currencyNote]).toEqual([false, [], 1, null]);
    expect(REPORTS_UI.emptyCurrency('USD')).toBe('No USD activity to report');
  });

  it('only EUR activity in the period: no USD figures, the EUR account is named', () => {
    const eurOnly = { ...data, transactions: data.transactions.filter((t) => t.accountId.startsWith('eur')) };
    const v = buildReportsView(eurOnly, MIXED_TODAY, 6, null);
    expect([v.hasAny, v.currencyNote]).toEqual([false, EUR_NOTE]);
  });
});

describe('category colours', () => {
  it('expense categories by position, one each (Phase 10J: never cycled, so no two share a colour); income gets none', () => {
    const idx = categoryColorIndex(data.categories);
    const expense = data.categories.filter((c) => c.kind === 'expense');
    expect([...idx.values()]).toEqual(expense.map((_, i) => i));
    expect(new Set(idx.values()).size).toBe(expense.length);
    expect(data.categories.filter((c) => c.kind === 'income').some((c) => idx.has(c.id))).toBe(false);
  });
});
