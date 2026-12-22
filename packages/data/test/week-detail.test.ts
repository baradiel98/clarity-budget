import { describe, expect, it } from 'vitest';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace, WEEK_UI, weekDetail, weeklySpending } from '../src';

const demo = (today: string) => buildDemoWorkspace(today, Date.parse(`${today}T12:00:00Z`));
/** A workspace with only these transactions, on the demo's accounts and categories. */
const only = (today: string, txs: Partial<Transaction>[]): WorkspaceData => {
  const d = demo(today);
  const base = d.transactions.find((t) => t.kind === 'expense' && !t.splits?.length)!;
  return { ...d, transactions: txs.map((t, i) => ({ ...base, occurrenceRef: undefined, id: `t${i}`, merchant: `M${i}`, categoryId: 'cat_groceries', ...t }) as Transaction) };
};
const parts = (d: ReturnType<typeof weekDetail>) => d.categories.reduce((n, c) => n + c.cents, 0) + d.restCents;

describe('weekDetail: what makes up a weekly bar', () => {
  it('the parts add up to the bar, and a finished week is compared with the grey bar, on any day of the year', () => {
    let checked = 0;
    for (const today of ['2026-11-13', '2026-09-17', '2026-10-31', '2027-02-28', '2027-03-31', '2028-02-29', '2026-12-01']) {
      const data = demo(today);
      for (const w of weeklySpending(data, today).weeks) {
        if (w.cents === null) continue;
        const d = weekDetail(data, today, w);
        expect([today, w.from, d.totalCents, parts(d)]).toEqual([today, w.from, w.cents, w.cents]);
        if (d.to === w.to && d.before) expect([today, w.from, d.before.cents]).toEqual([today, w.from, w.lastMonthCents]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it('splits, refunds, transfers, another currency and future dates follow the bar’s own rules', () => {
    const today = '2026-11-13';
    const data = only(today, [
      { date: '2026-11-09', amountCents: -10000, splits: [{ categoryId: 'cat_groceries', amountCents: -7000 }, { categoryId: 'cat_dining', amountCents: -3000 }] },
      { date: '2026-11-10', kind: 'refund', amountCents: 4000, categoryId: 'cat_shopping' },
      { date: '2026-11-10', amountCents: -500, categoryId: null },
      { date: '2026-11-11', kind: 'transfer', amountCents: -99900 },
      { date: '2026-11-14', amountCents: -88800 },
      { date: '2026-11-12', amountCents: -77700, accountId: 'elsewhere' },
    ]);
    const w = weeklySpending(data, today).weeks[1]!;
    const d = weekDetail(data, today, w);
    expect(d.totalCents).toBe(6500);
    expect(w.cents).toBe(6500);
    expect(d.categories.map((c) => [c.id, c.cents])).toEqual([['cat_groceries', 7000], ['cat_dining', 3000], [null, 500], ['cat_shopping', -4000]]);
    expect([d.to, d.count, d.refundsCents, d.purchases.map((t) => t.id)]).toEqual([today, 3, 4000, ['t0', 't2']]);
  });
  it('five categories are all shown; six become four and "2 more"', () => {
    const ids = demo('2026-11-13').categories.filter((c) => c.kind === 'expense').map((c) => c.id);
    const make = (n: number) => { const data = only('2026-11-13', ids.slice(0, n).map((categoryId, i) => ({ categoryId, date: '2026-11-02', amountCents: -(i + 1) * 100 }))); return weekDetail(data, '2026-11-13', { from: '2026-11-01', to: '2026-11-07' }); };
    expect([make(5).categories.length, make(5).restCount]).toEqual([5, 0]);
    expect([make(6).categories.length, make(6).restCount, make(6).restCents, parts(make(6))]).toEqual([4, 2, 300, 2100]);
  });
  it('a running week is compared with the same days of last month, named; a month without them gives no comparison', () => {
    const data = only('2026-11-13', [{ date: '2026-11-09', amountCents: -3000 }, { date: '2026-10-10', amountCents: -1000 }, { date: '2026-10-14', amountCents: -9000 }]);
    const d = weekDetail(data, '2026-11-13', { from: '2026-11-08', to: '2026-11-14' });
    expect(WEEK_UI.against(d, 'USD')).toBe('$20.00 more than Oct 8–13');
    expect(weekDetail(data, '2027-03-30', { from: '2027-03-29', to: '2027-03-31' }).before).toBeNull();
  });
});
