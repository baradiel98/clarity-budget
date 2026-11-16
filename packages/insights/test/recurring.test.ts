import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import type { RecurringItem, Transaction } from '@clarity/shared';
import { buildDemoWorkspace } from '@clarity/data';
import { detectRecurringPayments, type RecurringDetectionInput } from '../src';

/**
 * Phase 6A: repeated-payment detection. Every expected value below is worked out by hand from the dates and amounts in
 * the test (intervals in days; medians of integer cents, rounded down).
 */

let n = 0;
const tx = (p: Partial<Transaction> & { date: string; merchant: string }): Transaction => ({
  id: `t${String(++n).padStart(5, '0')}`, accountId: 'usd', kind: 'expense', status: 'confirmed', amountCents: -1549, categoryId: null, notes: '',
  provenance: { source: 'manual' }, createdAt: 0, updatedAt: 0, ...p,
} as Transaction);
const series = (merchant: string, dates: string[], amount: number | number[] = -1549, extra: Partial<Transaction> = {}): Transaction[] =>
  dates.map((date, i) => tx({ merchant, date, amountCents: Array.isArray(amount) ? amount[i]! : amount, ...extra }));
const item = (p: Partial<RecurringItem> & { id: string; name: string }): RecurringItem => ({
  kind: 'bill', accountId: 'usd', categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 1, anchor: '2026-01-01' }, amount: { type: 'fixed', cents: 1549 },
  weekendRule: 'none', startDate: '2026-01-01', trackFrom: '2026-01-01', paused: false, createdAt: 0, updatedAt: 0, ...p,
} as RecurringItem);
const ACCOUNTS = [{ id: 'usd', currency: 'USD' }, { id: 'usd2', currency: 'USD' }, { id: 'eur', currency: 'EUR' }];
const run = (transactions: Transaction[], today: string, recurring: RecurringItem[] = []) =>
  detectRecurringPayments({ transactions, accounts: ACCOUNTS, recurring, today } satisfies RecurringDetectionInput);

describe('sample data (Fri, Nov 13, 2026)', () => {
  const d = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 10));
  const r = detectRecurringPayments({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today: '2026-11-13' });

  it('reports no new pattern; Rent, Streaming, Electricity and Phone are already scheduled (their latest payments are linked)', () => {
    // Rent: Jun 1 … Oct 1 (history) + Nov 1 (linked) = 6; Streaming: Jun 9 … Oct 9 + Nov 9 (linked, on the card) = 6;
    // Electricity: Jun 18 … Sep 18 + Oct 18 (linked) = 5; Phone: Jun 22 … Sep 22 + Oct 22 (linked) = 5.
    // Every step is 30 or 31 days on the same day of the month.
    expect(r.patterns).toEqual([]);
    expect(r.suppressed.map((s) => [s.merchantKey, s.reason, s.transactionIds.length])).toEqual([['electricity', 'linked', 5], ['phone', 'linked', 5], ['rent', 'linked', 6], ['streaming', 'linked', 6]]);
    const rent = d.recurring.find((x) => x.name === 'Rent')!;
    expect(r.suppressed.find((s) => s.merchantKey === 'rent')!.recurringId).toBe(rent.id);
  });

  it('Blue Bottle Coffee is not a pattern, although its dates repeat (4th and 15th of every month)', () => {
    const coffee = d.transactions.filter((t) => t.merchant === 'Blue Bottle Coffee').map((t) => t.date).sort();
    expect(coffee).toEqual(['2026-06-04', '2026-06-15', '2026-07-04', '2026-07-15', '2026-08-04', '2026-08-15', '2026-09-04', '2026-09-15', '2026-10-04', '2026-11-01', '2026-11-11']);
    // steps 11, 19, 11, 20, 11, 20, 11, 19, 28, 10: they alternate, so no run fits one rhythm; the latest step
    // (Nov 1 → Nov 11, 10 days) fits none, so the latest run is a single payment
    expect(r.patterns.some((p) => p.merchantKey === 'blue bottle coffee')).toBe(false);
  });

  it('Phone has every month (Sep 22 restored by the sample-data id fix) and is suppressed, not reported', () => {
    expect(d.transactions.filter((t) => t.merchant === 'Phone').map((t) => t.date).sort()).toEqual(['2026-06-22', '2026-07-22', '2026-08-22', '2026-09-22', '2026-10-22']);
    expect(r.patterns.some((p) => p.merchantKey === 'phone')).toBe(false);
  });

  it('nothing is created or changed', () => {
    const before = JSON.stringify(d);
    detectRecurringPayments({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today: '2026-11-13' });
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe('patterns', () => {
  it('monthly, fixed, Likely: every step, figure and id worked by hand', () => {
    const r = run(series('StreamCo', ['2026-06-09', '2026-07-09', '2026-08-09', '2026-09-09', '2026-10-09']), '2026-11-05');
    expect(r.patterns).toHaveLength(1);
    const p = r.patterns[0]!;
    expect(p).toMatchObject({
      id: 'recurring:USD:streamco:monthly', kind: 'repeated_payment', merchant: 'StreamCo', currency: 'USD', cadence: 'monthly', confidence: 'likely',
      active: true, qualification: 'new', possiblyScheduledAs: [], intervalsDays: [30, 31, 31, 30], daysSinceLast: 27,
      amount: { kind: 'fixed', minCents: 1549, maxCents: 1549, medianCents: 1549, spreadCents: 0 }, accountIds: ['usd'], categoryIds: [null],
    });
    expect(p.occurrences.map((o) => [o.date, o.amountCents])).toEqual([['2026-06-09', 1549], ['2026-07-09', 1549], ['2026-08-09', 1549], ['2026-09-09', 1549], ['2026-10-09', 1549]]);
  });

  it('three occurrences are Possible; four are Likely', () => {
    expect(run(series('Gymnasium', ['2026-08-03', '2026-09-03', '2026-10-03']), '2026-10-20').patterns[0]!.confidence).toBe('possible');
    expect(run(series('Gymnasium', ['2026-07-03', '2026-08-03', '2026-09-03', '2026-10-03']), '2026-10-20').patterns[0]!.confidence).toBe('likely');
    expect(run(series('Gymnasium', ['2026-09-03', '2026-10-03']), '2026-10-20').patterns).toEqual([]); // two: not enough history
  });

  it('weekly and every two weeks', () => {
    const w = run(series('Laundromat', ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'], -800), '2026-10-28').patterns[0]!;
    expect([w.cadence, w.intervalsDays, w.confidence]).toEqual(['weekly', [7, 7, 7], 'likely']);
    const b = run(series('Cleaner', ['2026-09-04', '2026-09-18', '2026-10-02'], -6000), '2026-10-10').patterns[0]!;
    expect([b.cadence, b.intervalsDays, b.confidence, b.id]).toEqual(['biweekly', [14, 14], 'possible', 'recurring:USD:cleaner:biweekly']);
  });

  it('a weekly coffee habit is reported only as a repeated payment, never as a bill or subscription', () => {
    const r = run(series('Blue Bottle Coffee', ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09'], -575, { categoryId: 'cat_coffee' }), '2026-11-13');
    const p = r.patterns[0]!;
    expect([p.kind, p.cadence, p.confidence, p.qualification, p.amount.kind, p.categoryIds]).toEqual(['repeated_payment', 'weekly', 'likely', 'new', 'fixed', ['cat_coffee']]);
    expect(JSON.stringify(r)).not.toMatch(/bill|subscription/i);
  });
});

describe('amounts', () => {
  it('variable: spread 22.00 on a median of 91.50 (more than 10%)', () => {
    // amounts 80.00, 95.00, 88.00, 102.00 → sorted 80.00, 88.00, 95.00, 102.00; median (88.00 + 95.00) / 2 = 91.50
    const p = run(series('Power Co', ['2026-07-18', '2026-08-18', '2026-09-18', '2026-10-18'], [-8000, -9500, -8800, -10200]), '2026-11-01').patterns[0]!;
    expect(p.amount).toEqual({ kind: 'variable', minCents: 8000, maxCents: 10200, medianCents: 9150, spreadCents: 2200 });
  });

  it('fixed at exactly 10% of the median; variable one cent above', () => {
    const d = ['2026-07-18', '2026-08-18', '2026-09-18', '2026-10-18'];
    // 95.00, 100.00, 100.00, 105.00: median 100.00, spread 10.00 = 10%
    expect(run(series('Water', d, [-9500, -10000, -10000, -10500]), '2026-11-01').patterns[0]!.amount.kind).toBe('fixed');
    // 95.00, 100.00, 100.00, 105.01: median 100.00, spread 10.01 > 10%
    expect(run(series('Water', d, [-9500, -10000, -10000, -10501]), '2026-11-01').patterns[0]!.amount.kind).toBe('variable');
  });
});

describe('date boundaries', () => {
  it('weekly steps of 6 and 8 days fit; 5 and 9 do not', () => {
    expect(run(series('W', ['2026-10-01', '2026-10-07', '2026-10-15']), '2026-10-16').patterns[0]!.intervalsDays).toEqual([6, 8]);
    expect(run(series('W', ['2026-10-01', '2026-10-06', '2026-10-11']), '2026-10-16').patterns).toEqual([]);
    expect(run(series('W', ['2026-10-01', '2026-10-10', '2026-10-19']), '2026-10-20').patterns).toEqual([]);
  });

  it('every two weeks: 13 and 15 fit; 12 and 16 do not', () => {
    expect(run(series('B', ['2026-09-01', '2026-09-14', '2026-09-29']), '2026-10-01').patterns[0]!.intervalsDays).toEqual([13, 15]);
    expect(run(series('B', ['2026-09-01', '2026-09-13', '2026-09-29']), '2026-10-01').patterns).toEqual([]);
  });

  it('month ends: Jan 31, Feb 28, Mar 31, Apr 30 (2027) and the leap day in 2028 are one monthly rhythm', () => {
    expect(run(series('M', ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']), '2027-05-10').patterns[0]!.intervalsDays).toEqual([28, 31, 30]);
    expect(run(series('M', ['2028-01-31', '2028-02-29', '2028-03-31']), '2028-04-10').patterns[0]!.intervalsDays).toEqual([29, 31]);
  });

  it('a day of the month that wraps (Sep 30 → Nov 1) still matches; a drift of 4 days does not', () => {
    // Sep 30 → Nov 1 (32 days; 30th and 1st are 2 apart across the month end) → Dec 1 (30) → Dec 31 (30)
    expect(run(series('Wrap', ['2026-09-30', '2026-11-01', '2026-12-01', '2026-12-31']), '2027-01-05').patterns[0]!.intervalsDays).toEqual([32, 30, 30]);
    // Aug 1 → Sep 5 is 35 days (inside the band) but the day of the month moved by 4
    expect(run(series('Drift', ['2026-08-01', '2026-09-05', '2026-10-05', '2026-11-05']), '2026-11-10').patterns[0]!.occurrences.map((o) => o.date)).toEqual(['2026-09-05', '2026-10-05', '2026-11-05']);
  });

  it('a payment dated after today (a planned one) is not history', () => {
    expect(run(series('Plan', ['2026-09-10', '2026-10-10', '2026-11-10']), '2026-11-01').patterns).toEqual([]);
  });

  it('active within 1.5 cycles: monthly 45 days yes, 46 no; weekly 10 yes, 11 no; every two weeks 21 yes, 22 no', () => {
    const m = series('Mon', ['2026-07-15', '2026-08-15', '2026-09-15']);
    expect(run(m, '2026-10-30').patterns[0]!).toMatchObject({ active: true, daysSinceLast: 45 });
    expect(run(m, '2026-10-31').patterns[0]!).toMatchObject({ active: false, daysSinceLast: 46 });
    const w = series('Wk', ['2026-10-01', '2026-10-08', '2026-10-15']);
    expect(run(w, '2026-10-25').patterns[0]!.active).toBe(true);
    expect(run(w, '2026-10-26').patterns[0]!.active).toBe(false);
    const b = series('Bi', ['2026-09-03', '2026-09-17', '2026-10-01']);
    expect(run(b, '2026-10-22').patterns[0]!.active).toBe(true);
    expect(run(b, '2026-10-23').patterns[0]!.active).toBe(false);
  });
});

describe('inconsistent histories', () => {
  it('irregular payments (20, 40 and 25 days apart) are not a pattern', () => {
    expect(run(series('Florist', ['2026-06-01', '2026-06-21', '2026-07-31', '2026-08-25']), '2026-09-01').patterns).toEqual([]);
  });

  it('a missed cycle ends the run: only the payments after the gap count', () => {
    // Jan 15, Feb 15, (no March), Apr 15, May 15, Jun 15 → Feb 15 → Apr 15 is 59 days: the run is Apr, May, Jun
    const p = run(series('Insure', ['2026-01-15', '2026-02-15', '2026-04-15', '2026-05-15', '2026-06-15']), '2026-06-20').patterns[0]!;
    expect([p.occurrences.map((o) => o.date), p.intervalsDays, p.confidence]).toEqual([['2026-04-15', '2026-05-15', '2026-06-15'], [30, 31], 'possible']);
  });

  it('an extra purchase at the same payee, or two on one day, ends the run (no guessing which one belongs)', () => {
    const extra = run(series('Club', ['2026-06-05', '2026-07-05', '2026-08-05', '2026-08-20', '2026-09-05']), '2026-09-10');
    expect(extra.patterns).toEqual([]); // steps 30, 31, 15, 16: the latest run is one payment
    const sameDay = run(series('Cafe', ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-19']), '2026-10-20');
    expect(sameDay.patterns).toEqual([]); // a 0-day step
  });
});

describe('what is never combined or counted', () => {
  it('refunds, income, transfers, balance adjustments and positive amounts are left out', () => {
    const dates = ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'];
    const txs = [
      ...series('Same Payee', dates, 1549, { kind: 'refund' }),
      ...series('Same Payee', dates, 1549, { kind: 'income' }),
      ...series('Same Payee', dates, -1549, { kind: 'transfer', transferGroupId: 'g' }),
      ...series('Same Payee', dates, -1549, { kind: 'adjustment' }),
      ...series('Same Payee', dates, 1549, { kind: 'expense' }),
      ...series('Same Payee', dates, -1549, { kind: 'expense', transferGroupId: 'g2' }),
    ];
    expect(run(txs, '2026-10-05')).toEqual({ patterns: [], suppressed: [] });
  });

  it('currencies are never mixed: the same payee in USD and EUR is two patterns, each with its own amounts', () => {
    const r = run([
      ...series('Spotify', ['2026-07-02', '2026-08-02', '2026-09-02'], -1099, { accountId: 'usd' }),
      ...series('Spotify', ['2026-07-02', '2026-08-02', '2026-09-02'], -999, { accountId: 'eur' }),
    ], '2026-09-10');
    expect(r.patterns.map((p) => [p.id, p.currency, p.amount.medianCents, p.occurrences.length])).toEqual([
      ['recurring:EUR:spotify:monthly', 'EUR', 999, 3], ['recurring:USD:spotify:monthly', 'USD', 1099, 3],
    ]);
    // two in each currency: not enough in either, although four in total
    expect(run([...series('Spotify', ['2026-08-02', '2026-09-02'], -1099, { accountId: 'usd' }), ...series('Spotify', ['2026-08-02', '2026-09-02'], -999, { accountId: 'eur' })], '2026-09-10').patterns).toEqual([]);
  });

  it('two accounts in the same currency are one payee; unrelated payees with a shared first word stay apart', () => {
    const r = run([
      ...series('Spotify', ['2026-07-02', '2026-08-02'], -1099, { accountId: 'usd' }), ...series('POS SPOTIFY', ['2026-09-02'], -1099, { accountId: 'usd2' }),
      ...series('Amazon Prime', ['2026-07-02', '2026-08-02', '2026-09-02'], -1499), ...series('Amazon Marketplace', ['2026-07-20', '2026-08-20', '2026-09-20'], -2500),
    ], '2026-09-25');
    expect(r.patterns.map((p) => [p.merchantKey, p.accountIds])).toEqual([['amazon marketplace', ['usd']], ['amazon prime', ['usd']], ['spotify', ['usd', 'usd2']]]);
  });
});

describe('already scheduled', () => {
  const dates = ['2026-07-03', '2026-08-03', '2026-09-03', '2026-10-03'];

  it('linked to a scheduled item: suppressed, with the item and the transactions', () => {
    const txs = series('Iron Works', dates, -4000);
    txs[3] = { ...txs[3]!, occurrenceRef: { recurringId: 'r_gym', originalDate: '2026-10-03' } };
    const r = run(txs, '2026-10-10', [item({ id: 'r_gym', name: 'Gym' })]);
    expect(r.patterns).toEqual([]);
    expect(r.suppressed).toEqual([{ merchantKey: 'iron works', currency: 'USD', reason: 'linked', recurringId: 'r_gym', transactionIds: txs.map((t) => t.id) }]);
  });

  it('clearly named after a scheduled item ("GYM MEMBERSHIP" and "Gym"): suppressed', () => {
    const r = run(series('GYM MEMBERSHIP', dates, -4000), '2026-10-10', [item({ id: 'r_gym', name: 'Gym', amount: { type: 'fixed', cents: 3500 } })]);
    expect(r.patterns).toEqual([]);
    expect(r.suppressed.map((s) => [s.reason, s.recurringId])).toEqual([['name_match', 'r_gym']]);
  });

  it('uncertain (same category, amount within 10%, same day, another name): kept as Possible and marked possibly already scheduled', () => {
    const r = run(series('Iron Works', dates, -4000, { categoryId: 'cat_health' }), '2026-10-10', [
      item({ id: 'r_fit', name: 'Fitness club', categoryId: 'cat_health', amount: { type: 'fixed', cents: 3800 }, schedule: { freq: 'monthly', interval: 1, day: 3, anchor: '2026-01-03' } }),
    ]);
    // four consistent payments would be Likely; the possible match makes it Possible and says why
    expect(r.patterns[0]!).toMatchObject({ confidence: 'possible', qualification: 'possibly_scheduled', possiblyScheduledAs: [{ recurringId: 'r_fit', name: 'Fitness club' }] });
  });

  it('a scheduled item in another currency, for income, or on a different rhythm or amount does not count', () => {
    const r = run(series('Iron Works', dates, -4000, { categoryId: 'cat_health' }), '2026-10-10', [
      item({ id: 'r_eur', name: 'Iron Works', accountId: 'eur', categoryId: 'cat_health', amount: { type: 'fixed', cents: 4000 } }),
      item({ id: 'r_inc', name: 'Iron Works', kind: 'income', categoryId: 'cat_health', amount: { type: 'fixed', cents: 4000 } }),
      item({ id: 'r_wk', name: 'Other', categoryId: 'cat_health', amount: { type: 'fixed', cents: 4000 }, schedule: { freq: 'weekly', interval: 1, anchor: '2026-01-01' } }),
      item({ id: 'r_amt', name: 'Other', categoryId: 'cat_health', amount: { type: 'fixed', cents: 5000 }, schedule: { freq: 'monthly', interval: 1, day: 3, anchor: '2026-01-03' } }),
    ]);
    expect(r.patterns[0]!).toMatchObject({ confidence: 'likely', qualification: 'new', possiblyScheduledAs: [] });
    expect(r.suppressed).toEqual([]);
  });
});

describe('deterministic', () => {
  it('the same records in any order give the same result; nothing depends on the clock or randomness', () => {
    const txs = [
      ...series('StreamCo', ['2026-06-09', '2026-07-09', '2026-08-09', '2026-09-09']),
      ...series('Laundromat', ['2026-10-05', '2026-10-12', '2026-10-19'], -800),
      ...series('Spotify', ['2026-07-02', '2026-08-02', '2026-09-02'], -999, { accountId: 'eur' }),
    ];
    const a = run(txs, '2026-10-20');
    const b = run([...txs].reverse(), '2026-10-20');
    const c = run([...txs.filter((_, i) => i % 2), ...txs.filter((_, i) => !(i % 2))], '2026-10-20');
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    // StreamCo: 4, Likely, last Sep 9 (41 days, active); Laundromat: 3, Possible, active; Spotify: 3, Possible, last Sep 2 (48 days, inactive)
    expect(a.patterns.map((p) => [p.id, p.confidence, p.active])).toEqual([['recurring:USD:streamco:monthly', 'likely', true], ['recurring:USD:laundromat:weekly', 'possible', true], ['recurring:EUR:spotify:monthly', 'possible', false]]);
  });
});

describe('performance', () => {
  it('20,000 transactions: one pass and a sort per payee', () => {
    // 150 payees with a monthly rhythm over two years (3,600) plus 16,400 one-off purchases at 4,100 other payees
    const big: Transaction[] = [];
    const day = (k: number) => { const d = new Date(Date.UTC(2024, 0, 1) + k * 86_400_000); return d.toISOString().slice(0, 10); };
    for (let p = 0; p < 150; p++) for (let m = 0; m < 24; m++) big.push(tx({ merchant: `Monthly payee ${p}`, date: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-${String((p % 27) + 1).padStart(2, '0')}`, amountCents: -(1000 + p) }));
    for (let i = 0; big.length < 20_000; i++) big.push(tx({ merchant: `Shop ${i % 4100}`, date: day((i * 7) % 730), amountCents: -(500 + (i % 97)) }));
    expect(big).toHaveLength(20_000);
    detectRecurringPayments({ transactions: big, accounts: ACCOUNTS, recurring: [], today: '2026-01-10' }); // warm-up
    const runs: number[] = [];
    let r = detectRecurringPayments({ transactions: big, accounts: ACCOUNTS, recurring: [], today: '2026-01-10' });
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); r = detectRecurringPayments({ transactions: big, accounts: ACCOUNTS, recurring: [], today: '2026-01-10' }); runs.push(performance.now() - t0); }
    const med = [...runs].sort((x, y) => x - y)[2]!;
    if (process.env.INSIGHTS_PERF_OUT) writeFileSync(process.env.INSIGHTS_PERF_OUT, JSON.stringify({ runsMs: runs.map((x) => Math.round(x * 10) / 10), medianMs: Math.round(med * 10) / 10 }));
    expect(r.patterns.filter((p) => p.merchantKey.startsWith('monthly payee'))).toHaveLength(150);
    expect(r.patterns.every((p) => p.occurrences.length === 24 && p.confidence === 'likely')).toBe(true);
    expect(med).toBeLessThan(1000); // generous ceiling for slow machines; the measured figure is reported separately
  });
});
