import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDashboard, budgetSummary, computeSafeToSpend } from '@clarity/engine';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { buildSpendingView, createSessionDismissals, isMeaningfulChange, medianCents, SPENDING_RULES, type SpendingInput } from '../src';
import { SPENDING_TODAY, spendingWorkspace } from './fixtures/spending';

/** Phase 6D: changes in recorded spending. Hand-worked values: fixtures/spending.ts. */
const base = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const ws = () => spendingWorkspace(base());
const inputOf = (d: WorkspaceData, today = SPENDING_TODAY): SpendingInput => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, today, baseCurrency: d.settings.baseCurrency });

describe('rules', () => {
  it('thresholds are centralized: 25% and $50, both required, inclusive', () => {
    expect(SPENDING_RULES).toMatchObject({ minPctChange: 25, minAbsChangeCents: 5000, minHistoryMonths: 3, maxHistoryMonths: 6, minElapsedDays: 7, maxShown: 6 });
    expect(isMeaningfulChange(25000, 20000)).toBe(true); // +$50.00, exactly 25%
    expect(isMeaningfulChange(24999, 20000)).toBe(false); // $49.99
    expect(isMeaningfulChange(15000, 20000)).toBe(true); // −$50.00, −25%
    expect(isMeaningfulChange(30000, 24000)).toBe(true); // +$60.00 = 25% of $240.00
    expect(isMeaningfulChange(30001, 24001)).toBe(false); // +$60.00 < 25% of $240.01
    expect(isMeaningfulChange(110000, 100000)).toBe(false); // +$100.00 but only 10%
    expect(isMeaningfulChange(5000, 0)).toBe(true); // new spending of $50
    expect(isMeaningfulChange(4999, 0)).toBe(false);
  });
  it('median of integer cents (even count: lower-rounded mean of the middle two)', () => {
    expect(medianCents([10000, 10000, 90000, 10000])).toBe(10000);
    expect(medianCents([100, 301])).toBe(200);
    expect(medianCents([5, 1, 3])).toBe(3);
  });
});

describe('October against the median of Jun–Sep (fixture)', () => {
  const v = buildSpendingView(inputOf(ws()));
  const month = v.cards.filter((c) => c.comparison === 'month');

  it('the changes, largest first per currency (USD, then EUR), with the recorded amounts', () => {
    expect(v.state).toBe('ready');
    expect(v.cards.map((c) => [c.currency, c.title, c.amountText, c.medianText, c.changeText])).toEqual([
      ['USD', 'All recorded spending', '$730.00', '$500.00', '+$230.00 (+46%)'],
      ['USD', 'Costco', '$150.00', '$0.00', '+$150.00'],
      ['USD', 'Groceries', '$500.00', '$400.00', '+$100.00 (+25%)'],
      ['USD', 'Uncategorized', '$80.00', '$0.00', '+$80.00'],
      ['USD', 'Household', '$50.00', '$0.00', '+$50.00'],
      ['EUR', 'All recorded spending in EUR', '€300.00', '€100.00', '+€200.00 (+200%)'],
    ]);
    expect(month).toHaveLength(6);
    expect(v.checked).toEqual([
      'October 2026 compared with 4 complete months before it (Jun 2026 – Sep 2026).',
      'Nov 1–13, 2026 compared with the same days of 5 complete months before it (Jun 2026 – Oct 2026).',
      'October 2026 (EUR) compared with 4 complete months before it (Jun 2026 – Sep 2026).',
      'Nov 1–13, 2026 (EUR) compared with the same days of 5 complete months before it (Jun 2026 – Oct 2026).',
    ]);
  });

  it('states the period, the median, each earlier month and the change in plain words', () => {
    const all = v.cards[0]!;
    expect(all.periodText).toBe('October 2026');
    expect(all.history).toEqual([{ label: 'Jun 2026', amountText: '$500.00' }, { label: 'Jul 2026', amountText: '$500.00' }, { label: 'Aug 2026', amountText: '$1,300.00' }, { label: 'Sep 2026', amountText: '$500.00' }]);
    expect(all.sentence).toBe('All recorded spending in October 2026 was $730.00, $230.00 (46%) more than the median of 4 complete months, Jun 2026 – Sep 2026 ($500.00).');
    expect(v.cards.find((c) => c.title === 'Groceries')!.sentence).toBe('Recorded spending in Groceries in October 2026 was $500.00, $100.00 (25%) more than the median of 4 complete months, Jun 2026 – Sep 2026 ($400.00).');
    expect(v.cards.find((c) => c.title === 'Uncategorized')!.sentence).toBe('Uncategorized recorded spending in October 2026 was $80.00, $80.00 more than the median of 4 complete months, Jun 2026 – Sep 2026 ($0.00).');
    expect(v.cards.find((c) => c.title === 'Costco')!.sentence).toBe('Recorded spending with Costco in October 2026 was $150.00, $150.00 more than the median of 4 complete months, Jun 2026 – Sep 2026 ($0.00).');
  });

  it('one unusual month doesn\'t decide it: Dining\'s August $900 leaves the median at $100, so October\'s $100 is no change', () => {
    expect(v.cards.some((c) => c.title === 'Dining')).toBe(false);
  });

  it('refunds reduce the payee of the purchase they refund; splits count each part in its own category; transfers never count', () => {
    expect(v.cards.some((c) => c.title === 'Market')).toBe(false); // $200 + $260 − $60 = $400, the usual amount
    const groceries = v.cards.find((c) => c.title === 'Groceries')!;
    expect(groceries.evidence.map((e) => [e.dateText, e.label, e.amountText])).toEqual([
      ['Oct 22', 'Market refund', '+$60.00'], ['Oct 20', 'Market', '−$260.00'], ['Oct 12', 'Costco', '−$100.00'], ['Oct 5', 'Market', '−$200.00'],
    ]);
    expect(v.cards.find((c) => c.title === 'Household')!.evidence.map((e) => e.amountText)).toEqual(['−$50.00']);
    const all = v.cards[0]!;
    expect(all.evidence.some((e) => /savings|card payment/i.test(e.label))).toBe(false);
    expect(all.evidence.map((e) => e.amountText)).toEqual(['−$80.00', '+$60.00', '−$260.00', '−$100.00', '−$150.00', '−$200.00']);
    expect(all.transactions).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(groceries.transactions).toEqual({ from: '2026-10-01', to: '2026-10-31', category: 'groceries' });
    expect(v.cards.find((c) => c.title === 'Uncategorized')!.transactions.category).toBe('__none');
    expect(v.cards.find((c) => c.title === 'Costco')!.transactions.q).toBe('Costco');
  });

  it('a payee with the same figures as its category is not listed twice (Misc Shop = Uncategorized)', () => {
    expect(v.cards.some((c) => c.title === 'Misc Shop')).toBe(false);
  });

  it('currencies stay separate: the euro change is in euros, marked, and never mixed with dollars', () => {
    const eur = v.cards.find((c) => c.currency === 'EUR')!;
    expect(eur.currencyNote).toBe('Amounts in EUR');
    expect(JSON.stringify(eur)).not.toContain('$');
    for (const c of v.cards.filter((x) => x.currency === 'USD')) expect(JSON.stringify(c)).not.toContain('€');
  });
});

describe('this month so far', () => {
  it('compares Nov 1–13 only with Nov-like days 1–13 of earlier months, never whole months (no change in the fixture)', () => {
    const v = buildSpendingView(inputOf(ws()));
    expect(v.cards.some((c) => c.comparison === 'month_to_date')).toBe(false);
  });
  it('a rise so far this month: an extra $200 of Groceries on Nov 9 → $400 vs a $200 median for days 1–13', () => {
    const d = ws();
    const extra = { ...d.transactions.find((t) => t.date === '2026-11-05')!, id: 'sp_extra', date: '2026-11-09' } as Transaction;
    const v = buildSpendingView(inputOf({ ...d, transactions: [...d.transactions, extra] }));
    const mtd = v.cards.filter((c) => c.comparison === 'month_to_date');
    expect(mtd.map((c) => [c.title, c.periodText, c.amountText, c.medianText, c.changeText])).toEqual([
      ['All recorded spending', 'Nov 1–13, 2026', '$400.00', '$200.00', '+$200.00 (+100%)'],
    ]); // Groceries and Market have the same figures (days 1–13 hold only Market's groceries): listed once
    expect(mtd[0]!.history.map((h) => h.label)).toEqual(['Jun 1–13, 2026', 'Jul 1–13, 2026', 'Aug 1–13, 2026', 'Sep 1–13, 2026', 'Oct 1–13, 2026']);
    expect(mtd[0]!.history.map((h) => h.amountText)).toEqual(['$200.00', '$200.00', '$200.00', '$200.00', '$350.00']);
  });
  it('fewer than 7 days into the month: no comparison of this month yet', () => {
    const v = buildSpendingView(inputOf(ws(), '2026-11-06'));
    expect(v.checked.some((c) => c.startsWith('Nov'))).toBe(false);
  });
});

describe('history', () => {
  /** Records from `start` only; the earliest kept record is moved to `start` (so the record really starts that day). */
  const from = (start: string) => {
    const d = ws();
    const kept = d.transactions.filter((t) => t.date >= start).sort((a, b) => (a.date < b.date ? -1 : 1));
    kept[0] = { ...kept[0]!, date: start };
    return { ...d, transactions: kept };
  };
  it('records from Jul 1: exactly 3 earlier complete months (Jul–Sep) — October is compared', () => {
    const v = buildSpendingView(inputOf(from('2026-07-01')));
    expect(v.checked[0]).toBe('October 2026 compared with 3 complete months before it (Jul 2026 – Sep 2026).');
  });
  it('records from Jul 5 (July isn\'t complete): only Aug–Sep before October — no October claim; this month still compares with Aug–Oct', () => {
    const v = buildSpendingView(inputOf(from('2026-07-05')));
    expect(v.checked.some((c) => c.startsWith('October'))).toBe(false);
    expect(v.checked[0]).toBe('Nov 1–13, 2026 compared with the same days of 3 complete months before it (Aug 2026 – Oct 2026).');
  });
  it('insufficient history is not the same as no change', () => {
    const v = buildSpendingView(inputOf(from('2026-09-02')));
    expect([v.state, v.completeMonths, v.cards.length]).toEqual(['insufficient_history', 1, 0]);
    const flat = ws();
    const same = flat.transactions.filter((t) => t.date < '2026-10-01' && t.merchant === 'Market');
    const v2 = buildSpendingView(inputOf({ ...flat, transactions: same }, '2026-10-05'));
    expect(v2.state).toBe('none');
    expect(v2.checked[0]).toBe('September 2026 compared with 3 complete months before it (Jun 2026 – Aug 2026).');
  });
});

describe('sample data and safety', () => {
  it('sample data (Nov 13, 2026): both comparisons run and nothing passes both thresholds (deterministic)', () => {
    const d = base();
    const v = buildSpendingView(inputOf(d));
    expect([v.state, v.cards.length, v.completeMonths]).toEqual(['none', 0, 5]);
    expect(v.checked).toEqual([
      'October 2026 compared with 4 complete months before it (Jun 2026 – Sep 2026).',
      'Nov 1–13, 2026 compared with the same days of 5 complete months before it (Jun 2026 – Oct 2026).',
    ]);
    expect(buildSpendingView(inputOf(d))).toEqual(v);
  });
  it('dismissing hides a change for this session only and counts it', () => {
    const d = createSessionDismissals();
    const input = inputOf(ws());
    const all = buildSpendingView(input);
    d.dismiss(all.cards[0]!.id);
    const v = buildSpendingView(input, d.ids());
    expect(v.cards).toHaveLength(5);
    expect(v.dismissedCount).toBe(1);
    d.restoreAll();
    expect(buildSpendingView(input, d.ids())).toEqual(all);
  });
  it('nothing changes: records, budgets, Safe to Spend and the dashboard are identical before and after', () => {
    const d = ws();
    const before = JSON.stringify(d);
    const i = engineInput(d, SPENDING_TODAY);
    const sts = computeSafeToSpend(i);
    const dash = JSON.stringify(buildDashboard(i));
    const budget = JSON.stringify(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'));
    buildSpendingView(inputOf(d));
    expect(JSON.stringify(d)).toBe(before);
    expect(computeSafeToSpend(engineInput(d, SPENDING_TODAY))).toEqual(sts);
    expect(JSON.stringify(buildDashboard(engineInput(d, SPENDING_TODAY)))).toBe(dash);
    expect(JSON.stringify(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'))).toBe(budget);
  });
});
