import { setLocale } from '@clarity/shared';
import { describe, expect, it } from 'vitest';
import { buildDashboard } from '@clarity/engine';
import { budgetPace, buildDemoWorkspace, engineInput, merchantHistory, paceWords, safeToSpendPerDay, weeklySpending, weeklyWords } from '../src';

/**
 * Phase 12A (owner-approved combined design): the new figures, on the sample workspace, Fri, Nov 13, 2026.
 * Hand-checked values:
 *   Safe to Spend $2,421.42 covers Nov 13..Dec 31 = 18 + 31 = 49 days; 242142 / 49 = 4941.67 → 4941 ($49.41, rounded down).
 *   Budgets $960.00; budgeted spending by Nov 13 $239.25; even pace 96000 × 13 / 30 = 41600 ($416.00); under 41600 − 23925
 *   = 17675 ($176.75). October by the 13th $253.25; October in all $475.30.
 *   Spending by week (all categories): Nov 1–7 $1,551.57 (Rent $1,450.00 + groceries, fuel…), Nov 8–13 $172.16;
 *   1551.57 + 172.16 = 1723.73 = November so far. October weeks 1571.60 + 147.14 + 184.25 + 164.20 + 30.00 = 2097.19
 *   (October's total). October by the 13th $1,718.74 → November is $4.99 more.
 *   Whole Foods: Nov 12 −64.12; Oct 27 −71.20 + Oct 3 −72.95 = −144.15; Sep −74.10 − 69.50 = −143.60; Aug −64.90 − 70.65
 *   = −135.55; Jul −66.05 − 71.80 = −137.85; Jun −67.20 − 72.95 = −140.15.
 */
const TODAY = '2026-11-13';
const data = buildDemoWorkspace(TODAY, Date.UTC(2026, 10, 13));

describe('Safe to Spend a day', () => {
  it('splits it over the days it covers, rounded down', () => {
    const sts = buildDashboard(engineInput(data, TODAY)).safeToSpend;
    expect(sts.cents).toBe(242142);
    expect(sts.horizonEnd).toBe('2026-12-31');
    expect(safeToSpendPerDay(sts, TODAY)).toEqual({ cents: 4941, days: 49 });
  });
  it('none for a shortfall or zero', () => {
    const sts = buildDashboard(engineInput(data, TODAY)).safeToSpend;
    expect(safeToSpendPerDay({ ...sts, cents: -129498 }, TODAY)).toBeNull();
    expect(safeToSpendPerDay({ ...sts, cents: 0 }, TODAY)).toBeNull();
    expect(safeToSpendPerDay({ ...sts, cents: 100 }, '2026-12-31')).toEqual({ cents: 100, days: 1 }); // the last day
  });
});

describe('budget pace', () => {
  it('this month and October day by day, the even pace and the difference', () => {
    const p = budgetPace(data, TODAY)!;
    expect(p.thisMonth).toEqual([575, 575, 575, 3025, 3025, 3025, 8258, 12118, 12118, 16938, 17513, 23925, 23925]);
    expect(p.lastMonth).toHaveLength(31);
    expect(p.lastMonth[12]).toBe(25325);
    expect(p.lastMonth[30]).toBe(47530);
    expect([p.budgetedCents, p.spentCents, p.evenPaceCents, p.underCents, p.lastMonthSameDayCents, p.day, p.daysInMonth]).toEqual([96000, 23925, 41600, 17675, 25325, 13, 30]);
    expect(p.lastMonthLabel).toEqual({ y: 2026, m: 10 });
  });
  it('over pace is negative; no budgets gives none', () => {
    const big = { ...data, categories: data.categories.map((c) => (c.budgetCents != null ? { ...c, budgetCents: 1000 } : c)) }; // 5 × $10 = $50
    const p = budgetPace(big, TODAY)!;
    expect(p.budgetedCents).toBe(5000);
    expect(p.evenPaceCents).toBe(2167); // 5000 × 13 / 30 = 2166.67
    expect(p.underCents).toBe(2167 - 23925); // −21758: over
    expect(budgetPace({ ...data, categories: data.categories.map((c) => ({ ...c, budgetCents: null })) }, TODAY)).toBeNull();
  });
  it('on the 31st, last month (30 days) compares with its last day', () => {
    const p = budgetPace(data, '2026-12-31')!;
    expect(p.lastMonth).toHaveLength(30);
    expect(p.lastMonthSameDayCents).toBe(p.lastMonth[29]);
  });
});

describe('spending by week', () => {
  it('this month through today, October whole, the same-day comparison', () => {
    const w = weeklySpending(data, TODAY);
    expect(w.weeks.map((x) => [x.from, x.to, x.cents, x.lastMonthCents])).toEqual([
      ['2026-11-01', '2026-11-07', 155157, 157160],
      ['2026-11-08', '2026-11-14', 17216, 14714],
      ['2026-11-15', '2026-11-21', null, 18425],
      ['2026-11-22', '2026-11-28', null, 16420],
      ['2026-11-29', '2026-11-30', null, 3000],
    ]);
    expect(w.weeks.reduce((s, x) => s + (x.cents ?? 0), 0)).toBe(w.soFarCents);
    expect([w.soFarCents, w.lastMonthSameDayCents]).toEqual([172373, 171874]);
    expect(w.weeks.reduce((s, x) => s + x.lastMonthCents, 0)).toBe(209719);
  });
  it('February has four weeks; its last bucket is not invented', () => {
    const w = weeklySpending(data, '2027-02-10');
    expect(w.weeks.map((x) => [x.from, x.to])).toEqual([['2027-02-01', '2027-02-07'], ['2027-02-08', '2027-02-14'], ['2027-02-15', '2027-02-21'], ['2027-02-22', '2027-02-28']]);
  });
});

describe('merchant history', () => {
  const wf = data.transactions.find((t) => t.merchant === 'Whole Foods' && t.date === '2026-11-12')!;
  it('the same merchant by month, newest first, signed totals', () => {
    const h = merchantHistory(data, wf.id, TODAY)!;
    expect(h.merchant).toBe('Whole Foods');
    expect(h.months.map((m) => [m.month, m.totalCents, m.rows.map((r) => r.date)])).toEqual([
      ['2026-11', -6412, ['2026-11-12']],
      ['2026-10', -14415, ['2026-10-27', '2026-10-03']],
      ['2026-09', -14360, ['2026-09-17', '2026-09-03']],
      ['2026-08', -13555, ['2026-08-17', '2026-08-03']],
      ['2026-07', -13785, ['2026-07-17', '2026-07-03']],
      ['2026-06', -14015, ['2026-06-17', '2026-06-03']],
    ]);
    expect(h.otherCurrencyCount).toBe(0);
  });
  it('matches ignoring case and spaces; a refund lowers its month; other currencies are counted, not added; future and transfers left out', () => {
    const eur = { ...data.accounts[0]!, id: 'eur', currency: 'EUR' };
    const extra = [
      { ...wf, id: 'r1', kind: 'refund' as const, amountCents: 1000, merchant: '  whole foods ' },
      { ...wf, id: 'e1', accountId: 'eur', merchant: 'WHOLE FOODS' },
      { ...wf, id: 'f1', date: '2026-11-20' },
      { ...wf, id: 't1', kind: 'transfer' as const },
    ];
    const h = merchantHistory({ ...data, accounts: [...data.accounts, eur], transactions: [...data.transactions, ...extra] }, wf.id, TODAY)!;
    expect(h.months[0]!.totalCents).toBe(-6412 + 1000);
    expect(h.months[0]!.rows).toHaveLength(2);
    expect(h.otherCurrencyCount).toBe(1);
  });
  it('none without a merchant', () => {
    const t = { ...wf, id: 'n1', merchant: '  ' };
    expect(merchantHistory({ ...data, transactions: [...data.transactions, t] }, 'n1', TODAY)).toBeNull();
  });
});

describe('pace words (Phase 12C)', () => {
  it('under, with October by the same day', () => {
    const p = budgetPace(data, TODAY)!;
    expect(paceWords(p, 'USD')).toEqual({ flag: '$176.75 under', under: true, line: '$176.75 under an even pace. $14.00 less than October by the 13th.' });
  });
  it('over; more than last month; on pace; ordinals; no comparison without last month', () => {
    const p = budgetPace(data, TODAY)!;
    expect(paceWords({ ...p, underCents: -2500, spentCents: 26325 }, 'USD')).toEqual({ flag: '$25.00 over', under: false, line: '$25.00 over an even pace. $10.00 more than October by the 13th.' });
    expect(paceWords({ ...p, underCents: 0, spentCents: 25325 }, 'USD').line).toBe('Right on an even pace. The same as October by the 13th.');
    expect(paceWords({ ...p, day: 1 }, 'USD').line).toContain('by the 1st.');
    expect(paceWords({ ...p, day: 22 }, 'USD').line).toContain('by the 22nd.');
    expect(paceWords({ ...p, day: 23 }, 'USD').line).toContain('by the 23rd.');
    expect(paceWords({ ...p, day: 11 }, 'USD').line).toContain('by the 11th.');
    expect(paceWords({ ...p, lastMonth: p.lastMonth.map(() => 0), lastMonthSameDayCents: 0 }, 'USD').line).toBe('$176.75 under an even pace.');
  });
});

describe('weekly words (Phase 12D)', () => {
  it('this month so far against last month by the same day', () => {
    const w = weeklySpending(data, TODAY);
    // 1723.73 − 1718.74 = 4.99
    expect(weeklyWords(w, 'USD')).toBe('$4.99 more than October by the same day ($1,723.73 against $1,718.74).');
    expect(weeklyWords({ ...w, soFarCents: 171874 - 1000 }, 'USD')).toBe('$10.00 less than October by the same day ($1,708.74 against $1,718.74).');
    expect(weeklyWords({ ...w, soFarCents: 171874 }, 'USD')).toBe('The same as October by the same day ($1,718.74).');
    expect(weeklyWords({ ...w, weeks: w.weeks.map((x) => ({ ...x, lastMonthCents: 0 })) }, 'USD')).toBeNull();
  });
  it('more refunds than purchases: the totals keep their minus sign, the difference has none', () => {
    const w = weeklySpending(data, TODAY);
    const below = { ...w, soFarCents: -5000, lastMonthSameDayCents: 100 };
    expect(weeklyWords(below, 'USD')).toBe('$51.00 less than October by the same day (−$50.00 against $1.00).');
    expect(weeklyWords({ ...below, soFarCents: 100, lastMonthSameDayCents: -5000 }, 'USD')).toBe('$51.00 more than October by the same day ($1.00 against −$50.00).');
    expect(weeklyWords({ ...below, lastMonthSameDayCents: -5000 }, 'USD')).toBe('The same as October by the same day (−$50.00).');
    setLocale('es');
    try { expect(weeklyWords(below, 'USD')).toBe('$51.00 menos que en octubre al mismo día (−$50.00 contra $1.00).'); } finally { setLocale('en'); }
  });
});
