import { afterEach, describe, expect, it } from 'vitest';
import { formatLongWeekdayDate, setLocale, weekdayShort } from '@clarity/shared';
import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildMonthChecklist, cardRows, HOME_UI, nextUp } from '../src';
import { SAMPLE_NOW, SAMPLE_TODAY } from './fixtures/home-sample-nov13';

/**
 * Phase 23: what Home's timeline, Next up and bank list show. Hand-checked (sample data, Fri, Nov 13, 2026):
 *   Safe to Spend's period is Nov 13 → Dec 31 = 48 days. Paydays Nov 19, Dec 3, Dec 17, Dec 31 = days 6, 20, 34, 48 →
 *   12.5 %, 41.67 %, 70.83 %, 100 %. The low, $2,621.42 on Dec 1 = day 18 → 37.5 %.
 *   Cash from $2,871.23: Nov 18 −91.40 = 2,779.83; Nov 19 +1,860.00 = 4,639.83; Nov 22 −65.00 = 4,574.83;
 *   Nov 25 −253.41 = 4,321.42; Nov 30 −250.00 = 4,071.42 (the month-end figure).
 */
const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
const d = buildHomeView(data, SAMPLE_TODAY).dashboard;
const toCome = buildMonthChecklist(data, SAMPLE_TODAY, d).toCome;
afterEach(() => setLocale('en'));

describe('buildHomeTimeline', () => {
  it('paydays, bills and the low point at their share of the period; the picture in words', () => {
    const t = buildHomeTimeline(d, SAMPLE_TODAY, 'USD');
    expect(t.paydays.map((p) => [p.date, Number(p.pct.toFixed(2))])).toEqual([['2026-11-19', 12.5], ['2026-12-03', 41.67], ['2026-12-17', 70.83], ['2026-12-31', 100]]);
    expect(t.bills).toHaveLength(9);
    expect(t.low).toEqual({ date: '2026-12-01', cents: 262142, pct: 37.5 });
    expect(t.summary).toBe('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
  });
  it('skipped items and items charged to a card make no mark', () => {
    const skip = { ...d, upcoming: d.upcoming.map((u) => (u.label === 'Phone' ? { ...u, status: 'skipped' as const } : u.label === 'Electricity' ? { ...u, affectsCash: false } : u)) };
    expect(buildHomeTimeline(skip, SAMPLE_TODAY, 'USD').bills).toHaveLength(7);
  });
});

describe('nextUp', () => {
  it('each item and the projected cash at the end of its day; the last one is the month-end figure', () => {
    expect(nextUp(d, toCome).map((r) => [r.item.label, r.leavesCents])).toEqual([['Electricity', 277983], ['Paycheck', 463983], ['Phone', 457483], ['Card payment', 432142], ['Savings', 407142]]);
    expect(d.monthEnd.cents).toBe(407142);
  });
  it('two items on one day: only the last carries the end-of-day figure', () => {
    const phone = toCome.find((u) => u.label === 'Phone')!;
    const items = [toCome[0]!, { ...phone, id: 'same-day', date: toCome[0]!.date }];
    expect(nextUp(d, items).map((r) => r.leavesCents)).toEqual([null, 277983]);
  });
  it('no figure when the item does not move cash: on a card, unknown, skipped, another currency, already covered', () => {
    const u = toCome[0]!;
    const kinds: typeof toCome = [{ ...u, affectsCash: false }, { ...u, status: 'unknown' as const }, { ...u, status: 'skipped' as const }, { ...u, currency: 'EUR' as const }, { ...u, coveredByEarlierPayment: true }];
    for (const x of kinds) expect(nextUp(d, [x])[0]!.leavesCents).toBeNull();
  });
});

describe('cardRows', () => {
  it('the Visa with what is owed, $253.41; bank accounts are not in it', () => {
    expect(cardRows(d.balances)).toEqual([{ accountId: data.accounts.find((a) => a.name === 'Visa Card')!.id, name: 'Visa Card', kind: 'card', cents: 25341, pendingCents: 0, archived: false }]);
  });
});

describe('wording', () => {
  it('dates and labels in English and Spanish', () => {
    expect([formatLongWeekdayDate('2026-11-13'), weekdayShort('2026-11-18')]).toEqual(['Friday, Nov 13', 'Wed']);
    expect([HOME_UI.nextUp, HOME_UI.leaves, HOME_UI.lowest('2026-12-01')]).toEqual(['Next up', 'Leaves you with', 'Lowest Dec 1:']);
    setLocale('es');
    expect([formatLongWeekdayDate('2026-11-13'), weekdayShort('2026-11-18')]).toEqual(['Viernes, 13 nov', 'mié']);
    expect([HOME_UI.nextUp, HOME_UI.leaves, HOME_UI.lowest('2026-12-01')]).toEqual(['Lo que sigue', 'Te quedan', 'Mínimo 1 dic:']);
  });
});
