import { describe, expect, it } from 'vitest';
import { budgetRingSlices, buildBudgetView, buildDemoWorkspace, buildSpendingShare } from '../src';

/**
 * Phase 10M: Budget ring tabs. Sample, Fri, Nov 13, 2026 (budgets after Phase 10K: groceries 450, dining 180,
 * transport 180, shopping 100, entertainment 50 = 960.00; spent groceries 116.45, dining 50.10, transport 48.20,
 * shopping 24.50, entertainment 0 = 239.25):
 *   Planned: 450 (46.9 → 47%), 180 (18.75 → 19%), 180 (19%), 100 (10.4 → 10%), 50 (5.2 → 5%).
 *   Left: 333.55, 129.90, 131.80, 75.50, 50.00 = 720.75 → 46.3 → 46%, 18.0 → 18%, 18.3 → 18%, 10.5 → 11%, 6.9 → 7%: 100 in all (Phase 62; 10% before, 99 in all).
 */
const TODAY = '2026-11-13';
const data = buildDemoWorkspace(TODAY, Date.UTC(2026, 10, 13, 10));
const view = buildBudgetView(data, TODAY, '2026-11');
const share = buildSpendingShare(data, TODAY, '2026-11');

describe('Budget ring tabs', () => {
  it('Planned: each budget and its share of $960.00', () => {
    const r = budgetRingSlices(view, share, 'planned');
    expect(r.totalCents).toBe(96000);
    expect(r.slices.map((s) => [s.name, s.cents, s.pct])).toEqual([['Groceries', 45000, 47], ['Dining out', 18000, 19], ['Transport', 18000, 19], ['Shopping', 10000, 10], ['Entertainment', 5000, 5]]);
  });
  it('Left: what is left of each budget, adding up to $720.75 (Budget’s own figure)', () => {
    const r = budgetRingSlices(view, share, 'left');
    expect(r.totalCents).toBe(72075);
    expect(r.totalCents).toBe(view.summary.remainingCents);
    expect(r.slices.map((s) => [s.name, s.cents, s.pct])).toEqual([['Groceries', 33355, 46], ['Transport', 13180, 18], ['Dining out', 12990, 18], ['Shopping', 7550, 11], ['Entertainment', 5000, 7]]);
  });
  it('Spent: the month’s purchases by category (Where it went), $1,723.73 in total', () => {
    const r = budgetRingSlices(view, share, 'spent');
    expect(r.totalCents).toBe(172373);
    expect(r.slices[0]).toMatchObject({ name: 'Rent & mortgage', cents: 145000, pct: 84 });
  });
  it('an overspent budget has nothing left (it is left out of Left)', () => {
    const over = { ...data, categories: data.categories.map((c) => (c.id === 'cat_shopping' ? { ...c, budgetCents: 1000 } : c)) };
    const r = budgetRingSlices(buildBudgetView(over, TODAY, '2026-11'), share, 'left');
    expect(r.slices.find((s) => s.name === 'Shopping')).toBeUndefined();
  });
});
