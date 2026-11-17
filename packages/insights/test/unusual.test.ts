import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, engineInput, evaluate } from '@clarity/data';
import { buildDashboard, budgetSummary, computeSafeToSpend } from '@clarity/engine';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { buildUnusualView, createSessionDismissals, isLargeOutlier, madCents, percentileCents, UNUSUAL_INTRO, UNUSUAL_KIND_LABEL, UNUSUAL_RULES, type UnusualInput } from '../src';
import { UNUSUAL_TODAY, unusualWorkspace } from './fixtures/unusual';

/** Phase 6E: unusual activity. Hand-worked values: fixtures/unusual.ts. */
const base = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const ws = () => unusualWorkspace(base());
const inputOf = (d: WorkspaceData, today = UNUSUAL_TODAY): UnusualInput => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, recurring: d.recurring, today, baseCurrency: d.settings.baseCurrency });
const summary = (d: WorkspaceData) => buildUnusualView(inputOf(d)).cards.map((c) => [c.kind, c.title, c.amountText]);

describe('rules', () => {
  it('thresholds are centralized', () => {
    expect(UNUSUAL_RULES).toMatchObject({
      recentDays: 60,
      large: { minHistory: 5, zNumerator: 6745, zDenominator: 35000, minScalePctOfMedian: 5, minScaleCents: 100, minAboveMedianCents: 5000 },
      newPayee: { minHistory: 30, minHistoryMonths: 3, percentile: 95, minCents: 10000 },
      frequency: { minHistoryMonths: 3, lookBackMonths: 6, minMedianCount: 1, minExtra: 3, minRatio: 2 },
      maxShown: 8,
    });
  });
  it('median absolute deviation and nearest-rank percentile (integer cents)', () => {
    expect(madCents([6000, 6100, 6200, 6300, 6400, 6500, 6600, 6800, 6800], 6400)).toBe(200);
    expect(percentileCents(Array.from({ length: 20 }, (_, i) => i + 1), 95)).toBe(19);
    expect(percentileCents([5], 95)).toBe(5);
  });
  it('large: identical history (MAD $0) uses a scale of 5% of the median, so the $50 floor decides: $150.00 yes, $149.99 no', () => {
    const h = [10000, 10000, 10000, 10000, 10000];
    expect(isLargeOutlier(15000, h)).toMatchObject({ outlier: true, median: 10000, mad: 0, scale: 500 });
    expect(isLargeOutlier(14999, h).outlier).toBe(false);
  });
  it('large: with real variation the modified z-score decides: 0.6745 × 518.91 / 100 ≥ 3.5 yes; 518.90 no', () => {
    const h = [100000, 110000, 120000, 130000, 140000]; // median $1,200.00, MAD $100.00
    expect(isLargeOutlier(120000 + 51891, h)).toMatchObject({ outlier: true, median: 120000, mad: 10000, scale: 10000 });
    expect(isLargeOutlier(120000 + 51890, h).outlier).toBe(false);
  });
  it('large: fewer than 5 earlier purchases is never enough', () => {
    expect(isLargeOutlier(1000000, [1000, 1000, 1000, 1000]).outlier).toBe(false);
  });
  it('wording is cautious: never fraud, unauthorized or suspicious', () => {
    expect(`${UNUSUAL_INTRO} ${Object.values(UNUSUAL_KIND_LABEL).join(' ')}`).not.toMatch(/fraud|unauthori|suspicious|scam/i);
    expect(UNUSUAL_KIND_LABEL.duplicate).toBe('Possible duplicate');
  });
});

describe('fixture (Fri, Nov 13, 2026)', () => {
  const v = buildUnusualView(inputOf(ws()));

  it('lists the hand-worked findings: duplicates first, then large, first purchases, frequency; per currency', () => {
    expect(v.state).toBe('ready');
    expect(v.cards.map((c) => [c.kind, c.title, c.amountText, c.dateText])).toEqual([
      ['duplicate', 'Cinema', '$28.00', 'Tue, Nov 10'],
      ['large', 'Corner Grocery', '$190.00', 'Sun, Nov 8'],
      ['new_payee', 'Furniture Hub', '$850.00', 'Mon, Nov 2'],
      ['frequency', 'Dining', '10 purchases', 'October 2026'],
      ['frequency', 'Daily Lunch', '8 purchases', 'October 2026'],
      ['large', 'Café Paris', '€150.00', 'Mon, Nov 9'],
    ]);
  });

  it('large: the reason, the baseline and the history compared with', () => {
    const c = v.cards.find((x) => x.kind === 'large' && x.title === 'Corner Grocery')!;
    expect(c.reason).toBe('Unusually large compared with your recorded history: $190.00 is $126.00 more than the usual (median) amount of your 9 earlier recorded purchases from this payee.');
    expect(c.baseline).toBe('Median of 9 earlier purchases: $64.00; their usual variation (median absolute deviation): $2.00.');
    expect(c.evidence.map((e) => [e.dateText, e.amountText, e.note ?? ''])).toEqual([
      ['Nov 8', '$190.00', 'This purchase'], ['Oct 25', '$68.00', ''], ['Sep 20', '$68.00', ''], ['Sep 3', '$66.00', ''], ['Aug 20', '$65.00', ''],
      ['Aug 3', '$64.00', ''], ['Jul 20', '$63.00', ''], ['Jul 3', '$62.00', ''], ['Jun 20', '$61.00', ''], ['Jun 3', '$60.00', ''],
    ]);
    expect(c.transactionId).toBe(ws().transactions.find((t) => t.merchant === 'Corner Grocery' && t.date === '2026-11-08')!.id);
    expect(c.transactions).toEqual({ q: 'Corner Grocery', from: '2026-06-03', to: '2026-11-08' });
  });

  it('a large first purchase: compared with the 95th percentile of all earlier purchases, with the largest listed', () => {
    const c = v.cards.find((x) => x.kind === 'new_payee')!;
    expect(c.reason).toBe('Your first recorded purchase from this payee, and larger than 95% of your 64 earlier recorded purchases in USD.');
    expect(c.baseline).toBe('95th percentile of 64 earlier purchases over 6 months: $90.00. Your largest earlier purchases are listed.');
    expect(c.evidence).toHaveLength(6);
  });

  it('possible duplicate: the existing rule (same account, date, amount and payee), with both records as evidence', () => {
    const c = v.cards.find((x) => x.kind === 'duplicate')!;
    expect(c.kindLabel).toBe('Possible duplicate');
    expect(c.baseline).toBe('Matched on: Checking, Tue, Nov 10, $28.00, Cinema.');
    expect(c.evidence.map((e) => [e.dateText, e.amountText, e.note])).toEqual([['Nov 10', '$28.00', 'Entered by hand'], ['Nov 10', '$28.00', 'Entered by hand']]);
    expect(c.reason).toContain('only you can tell');
  });

  it('frequency: months with recorded transactions only, the accounts compared, and the counts per month', () => {
    const c = v.cards.find((x) => x.title === 'Daily Lunch')!;
    expect(c.reason).toBe('8 recorded purchases from Daily Lunch in October 2026, compared with a usual (median) 2 a month.');
    expect(c.baseline).toBe('Median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): 2, 2, 2 a month. Accounts compared: Checking.');
    expect(c.evidence).toHaveLength(8);
    expect(c.transactions).toEqual({ from: '2026-10-01', to: '2026-10-31', q: 'Daily Lunch' });
    expect(v.cards.find((x) => x.title === 'Dining')!.transactions!.category).toBe('dining');
  });

  it('deliberately not flagged: ordinary variation, too little history, under $50 above, refunded, scheduled, a name variation, small new payee, distinct bank ids, transfers, card payments', () => {
    const titles = v.cards.map((c) => c.title);
    for (const t of ['Rare Shop', 'Coffee Spot', 'Gadget Store', 'Gym', 'Whole Foods', 'WHOLE FOODS #123', 'Bakery New', 'Parking', 'Kiosk', 'To savings', 'Card payment']) expect(titles).not.toContain(t);
    expect(v.cards.filter((c) => c.title === 'Corner Grocery')).toHaveLength(1); // Oct 25 $68.00 is ordinary
  });

  it('currencies stay separate: the euro purchase is compared only with euro purchases, in euros', () => {
    const c = v.cards.find((x) => x.currency === 'EUR')!;
    expect(c).toMatchObject({ currencyNote: 'Amounts in EUR', amountText: '€150.00' });
    expect(c.baseline).toBe('Median of 6 earlier purchases: €4.00; their usual variation (median absolute deviation): €0.00.');
    expect(JSON.stringify(c)).not.toContain('$');
  });

  it('the same result whatever the order of the transactions', () => {
    const d = ws();
    const shuffled = { ...d, transactions: [...d.transactions].reverse() };
    const odd = { ...d, transactions: [...d.transactions].sort((a, b) => (a.merchant < b.merchant ? 1 : -1)) };
    expect(buildUnusualView(inputOf(shuffled))).toEqual(v);
    expect(buildUnusualView(inputOf(odd))).toEqual(v);
  });
});

describe('exclusions and boundaries', () => {
  it('a duplicate the user marked as separate, or one in another account, is not listed', () => {
    const d = ws();
    const [a, b] = d.transactions.filter((t) => t.merchant === 'Cinema');
    const marked = { ...d, transactions: d.transactions.map((t) => (t.id === b!.id ? { ...t, provenance: { ...t.provenance, separateFrom: [a!.id] } } : t)) };
    expect(buildUnusualView(inputOf(marked)).cards.some((c) => c.kind === 'duplicate')).toBe(false);
    const other = { ...d, transactions: d.transactions.map((t) => (t.id === b!.id ? { ...t, accountId: 'visa' } : t)) };
    expect(buildUnusualView(inputOf(other)).cards.some((c) => c.kind === 'duplicate')).toBe(false);
  });
  it('a different amount by a cent or a different day is not a duplicate', () => {
    const d = ws();
    const b = d.transactions.filter((t) => t.merchant === 'Cinema')[1]!;
    expect(buildUnusualView(inputOf({ ...d, transactions: d.transactions.map((t) => (t.id === b.id ? { ...t, amountCents: -2801 } : t)) })).cards.some((c) => c.kind === 'duplicate')).toBe(false);
    expect(buildUnusualView(inputOf({ ...d, transactions: d.transactions.map((t) => (t.id === b.id ? { ...t, date: '2026-11-11' } : t)) })).cards.some((c) => c.kind === 'duplicate')).toBe(false);
  });
  it('a first purchase needs 30 earlier purchases over 3 months: with fewer, Furniture Hub is not listed', () => {
    const d = ws();
    const fewer = { ...d, transactions: d.transactions.filter((t) => !(t.merchant === 'Daily Lunch' || t.merchant === 'Whole Foods' || t.merchant === 'Parking' || t.merchant === 'Gym')) };
    expect(buildUnusualView(inputOf(fewer)).cards.some((c) => c.kind === 'new_payee')).toBe(false);
  });
  it('frequency never reads a month with no records as zero: without any August records, too few months remain', () => {
    const d = ws();
    const noAug = { ...d, transactions: d.transactions.filter((t) => !t.date.startsWith('2026-08')) };
    expect(buildUnusualView(inputOf(noAug)).cards.some((c) => c.kind === 'frequency')).toBe(false);
  });
  it('a split purchase counts once in each category it touches (4 split Mega Mart purchases → Groceries 7 vs 3 a month)', () => {
    const d = ws();
    const t0 = d.transactions[0]!;
    const splits = ['2026-10-04', '2026-10-11', '2026-10-18', '2026-10-21'].map((date, i) => ({ ...t0, id: `mm${i}`, date, amountCents: -3000, merchant: 'Mega Mart', categoryId: null, splits: [{ categoryId: 'groceries', amountCents: -2000 }, { categoryId: 'dining', amountCents: -1000 }] }) as Transaction);
    const v = buildUnusualView(inputOf({ ...d, transactions: [...d.transactions, ...splits] }));
    expect(v.cards.filter((c) => c.kind === 'frequency').map((c) => [c.title, c.amountText])).toEqual([['Dining', '14 purchases'], ['Groceries', '7 purchases'], ['Daily Lunch', '8 purchases']]);
  });
  it('a purchase from the same day is not history for it (only earlier days count)', () => {
    const d = ws();
    const big = d.transactions.find((t) => t.merchant === 'Corner Grocery' && t.date === '2026-11-08')!;
    const sameDay = { ...big, id: 'un_000', amountCents: -6400 } as Transaction; // sorts before it by id
    const c = buildUnusualView(inputOf({ ...d, transactions: [...d.transactions, sameDay] })).cards.find((x) => x.kind === 'large' && x.title === 'Corner Grocery')!;
    expect(c.baseline).toBe('Median of 9 earlier purchases: $64.00; their usual variation (median absolute deviation): $2.00.');
  });
  it('the current month is never compared for frequency', () => {
    expect(buildUnusualView(inputOf(ws())).cards.filter((c) => c.kind === 'frequency').every((c) => c.dateText === 'October 2026')).toBe(true);
  });
});

describe('states, dismissal and safety', () => {
  it('sample data: enough history, nothing unusual', () => {
    expect(buildUnusualView(inputOf(base())).state).toBe('none');
  });
  it('too little history: insufficient; possible duplicates are still checked', () => {
    const d = ws();
    const few = { ...d, transactions: d.transactions.filter((t) => t.date >= '2026-11-01') };
    expect(buildUnusualView(inputOf(few)).cards.map((c) => c.kind)).toEqual(['duplicate']);
    const fewer = { ...d, transactions: few.transactions.filter((t) => t.merchant !== 'Cinema') };
    expect(buildUnusualView(inputOf(fewer)).state).toBe('insufficient_history');
  });
  it('dismissing hides a finding for this session only and counts it', () => {
    const input = inputOf(ws());
    const all = buildUnusualView(input);
    const d = createSessionDismissals();
    d.dismiss(all.cards[0]!.id);
    const v = buildUnusualView(input, d.ids());
    expect([v.cards.length, v.dismissedCount]).toEqual([5, 1]);
    d.restoreMatching('unusual:');
    expect(buildUnusualView(input, d.ids())).toEqual(all);
  });
  it('opening and dismissing change nothing: records, budgets, Safe to Spend, the dashboard and the What-if outcome', () => {
    const d = ws();
    const before = JSON.stringify(d);
    const i = engineInput(d, UNUSUAL_TODAY);
    const sts = computeSafeToSpend(i);
    const dash = JSON.stringify(buildDashboard(i));
    const budget = JSON.stringify(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'));
    const whatIf = JSON.stringify(evaluate(d, UNUSUAL_TODAY)); // the outcome What-if compares a scenario against
    const dz = createSessionDismissals();
    for (const c of buildUnusualView(inputOf(d)).cards) dz.dismiss(c.id);
    buildUnusualView(inputOf(d), dz.ids());
    expect(JSON.stringify(d)).toBe(before);
    expect(computeSafeToSpend(engineInput(d, UNUSUAL_TODAY))).toEqual(sts);
    expect(JSON.stringify(buildDashboard(engineInput(d, UNUSUAL_TODAY)))).toBe(dash);
    expect(JSON.stringify(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'))).toBe(budget);
    expect(JSON.stringify(evaluate(d, UNUSUAL_TODAY))).toBe(whatIf);
  });
  it('summary helper stays stable', () => {
    expect(summary(ws())).toHaveLength(6);
  });
});
