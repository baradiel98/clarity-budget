import { describe, expect, it } from 'vitest';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace, buildReportsView, buildSpendingShare, buildWeekSpending } from '../src';

/**
 * Phase 10J: the Home "last 7 days" bars and the Budget "Where it went" ring. Expected values are worked out by hand from
 * the sample data on Fri, Nov 13, 2026 (packages/data/src/demo.ts; the same figures the Transactions list shows):
 *   Nov 7 Trader Joe's −52.33 Groceries · Nov 8 Corner Bistro −38.60 Dining out · Nov 9 Streaming −15.49 Subscriptions
 *   Nov 10 Shell −48.20 Transport · Nov 11 Blue Bottle −5.75 Dining out · Nov 12 Whole Foods −64.12 Groceries · Nov 13
 *   nothing. (Phase 10K: the default categories have no Coffee or Fuel; the sample files coffee under Dining out and fuel
 *   under Transport.)
 *   7 days: 52.33 + 38.60 + 15.49 + 48.20 + 5.75 + 64.12 = 224.49.
 *   November through the 13th: Rent 1,450.00; Groceries 116.45 (64.12 + 52.33); Dining out 50.10 (38.60 + 5.75 × 2);
 *   Transport 48.20; Shopping 24.50; Health 18.99; Subscriptions 15.49 = 1,723.73.
 */
const TODAY = '2026-11-13';
const data = buildDemoWorkspace(TODAY, Date.UTC(2026, 10, 13, 10));
const refundOn = (d: WorkspaceData, date: string, cents: number): WorkspaceData => {
  const base = d.transactions.find((t) => t.merchant === 'Whole Foods')!;
  const r: Transaction = { ...base, id: 'tx_refund_10j', kind: 'refund', date, amountCents: cents, merchant: 'Whole Foods refund' };
  return { ...d, transactions: [...d.transactions, r] };
};

describe('last 7 days (Home)', () => {
  it('today and the six days before, purchases per day by category; the total is spending', () => {
    const w = buildWeekSpending(data, TODAY);
    expect([w.from, w.to]).toEqual(['2026-11-07', '2026-11-13']);
    expect(w.days.map((d) => d.date)).toEqual(['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13']);
    expect(w.days.map((d) => d.purchasesCents)).toEqual([5233, 3860, 1549, 4820, 575, 6412, 0]);
    expect(w.days.map((d) => d.parts.map((p) => p.categoryId))).toEqual([['cat_groceries'], ['cat_dining'], ['cat_subscriptions'], ['cat_transport'], ['cat_dining'], ['cat_groceries'], []]);
    expect([w.spendingCents, w.purchasesCents, w.refundsCents]).toEqual([22449, 22449, 0]);
    expect(w.max).toBe(6412);
    expect(w.topDay).toEqual({ date: '2026-11-12', cents: 6412, categoryId: 'cat_groceries' });
  });

  it('a refund lowers the total (spending) but not the bars (purchases); the difference is shown as refunds', () => {
    const w = buildWeekSpending(refundOn(data, '2026-11-12', 1000), TODAY);
    expect(w.days[5]!.purchasesCents).toBe(6412);
    expect([w.spendingCents, w.purchasesCents, w.refundsCents]).toEqual([21449, 22449, 1000]); // 224.49 − 10.00
  });

  it('transfers and income are never spending; nothing bought → no top day', () => {
    const empty = { ...data, transactions: data.transactions.filter((t) => t.kind !== 'expense') };
    const w = buildWeekSpending(empty, TODAY);
    expect(w.days.every((d) => d.parts.length === 0)).toBe(true);
    expect([w.spendingCents, w.max, w.topDay]).toEqual([0, 1, null]);
  });
});

describe('Where it went (Budget)', () => {
  it('November through today: purchases by category, largest first, whole-percent shares of purchases', () => {
    const s = buildSpendingShare(data, TODAY, '2026-11');
    expect([s.from, s.to]).toEqual(['2026-11-01', '2026-11-13']);
    expect(s.slices.map((r) => [r.name, r.cents, r.pct])).toEqual([
      ['Rent & mortgage', 145000, 84], // 1450.00 / 1723.73 = 84.1%
      ['Groceries', 11645, 7], // 6.76%
      ['Dining out', 5010, 3], // 2.91%
      ['Transport', 4820, 3], // 2.80%
      ['Shopping', 2450, 1], // 1.42%
      ['Health', 1899, 1], // 1.10%
      ['Subscriptions', 1549, 1], // 0.90%
    ]); // 84 + 7 + 3 + 3 + 1 + 1 + 1 = 100
    expect([s.purchasesCents, s.spendingCents, s.refundsCents]).toEqual([172373, 172373, 0]);
  });

  it('agrees with Reports for the same month (the same engine figures)', () => {
    const s = buildSpendingShare(data, TODAY, '2026-11');
    const r = buildReportsView(data, TODAY, 1, '2026-11');
    expect(s.spendingCents).toBe(r.categoryTotals.netCents);
    expect(s.purchasesCents).toBe(r.categoryTotals.purchasesCents);
    expect(s.slices.map((x) => [x.id, x.cents, x.pct])).toEqual(r.categories.filter((c) => c.purchasesCents > 0).map((c) => [c.id, c.purchasesCents, c.pct]));
  });

  it('with a refund: the centre (spending) drops, the shares stay shares of purchases', () => {
    const s = buildSpendingShare(refundOn(data, '2026-11-12', 1000), TODAY, '2026-11');
    expect([s.purchasesCents, s.spendingCents, s.refundsCents]).toEqual([172373, 171373, 1000]);
    expect(s.slices.find((x) => x.name === 'Groceries')!.cents).toBe(11645);
  });

  it('a future month has nothing yet; a past month covers the whole month', () => {
    expect(buildSpendingShare(data, TODAY, '2026-12').slices).toEqual([]);
    const oct = buildSpendingShare(data, TODAY, '2026-10');
    expect([oct.from, oct.to]).toEqual(['2026-10-01', '2026-10-31']);
    expect(oct.slices.reduce((a, r) => a + r.pct, 0)).toBeGreaterThan(0);
  });
});
