import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDashboard, budgetSummary, computeSafeToSpend } from '@clarity/engine';
import type { Account, Transaction, WorkspaceData } from '@clarity/shared';
import { buildSpendingView, createSessionDismissals, isMeaningfulChange, medianCents, SPENDING_INSUFFICIENT, SPENDING_INTRO, SPENDING_RULES, type SpendingInput } from '../src';
import { SPENDING_TODAY, spendingWorkspace } from './fixtures/spending';

/**
 * Phase 6D: changes in recorded spending. Hand-worked values: fixtures/spending.ts. Coverage fix (2026-11-17): only
 * months/periods in which every included account has recorded transactions are used, never an account's first month;
 * a month in progress, or a period with spending in a left-out account, is checked for increases only.
 */
const base = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const ws = () => spendingWorkspace(base());
const inputOf = (d: WorkspaceData, today = SPENDING_TODAY): SpendingInput => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, today, baseCurrency: d.settings.baseCurrency });
const withTx = (d: WorkspaceData, keep: (t: Transaction) => boolean): WorkspaceData => ({ ...d, transactions: d.transactions.filter(keep) });

describe('rules (unchanged)', () => {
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
  it('wording: recorded transactions only, never "complete"; a quiet month can\'t be told from an unrecorded one', () => {
    expect(SPENDING_INTRO).toContain('can’t tell a quiet month from one that wasn’t recorded');
    expect(SPENDING_INTRO).toContain('may miss spending that was never entered');
    expect(SPENDING_INSUFFICIENT(1)).toBe('Clarity compares only months with recorded transactions, and needs 3 earlier months with recorded transactions in the same accounts (not counting each account’s first month of records). The account with the most has 1 so far. A month with no records is skipped, never counted as $0.');
    expect(`${SPENDING_INTRO} ${SPENDING_INSUFFICIENT(0)}`).not.toMatch(/complete month|verified/i);
  });
});

describe('October (fixture): Checking and Visa, Jul–Sep (June is each account\'s first month)', () => {
  const v = buildSpendingView(inputOf(ws()));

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
    expect(v.checked).toEqual([
      'October 2026 compared with 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026). Accounts compared: Checking and Visa. Skipped: Apr 2026, May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records).',
      'Nov 1-13, 2026 compared with the same days in 4 earlier months with recorded transactions (Jul 2026, Aug 2026, Sep 2026 and Oct 2026). A month in progress is checked for increases only. Accounts compared: Checking. Skipped: May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records). Not included: Visa (no recorded transactions in every period compared, or its first month of records).',
      'October 2026 (EUR) compared with 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026). Accounts compared: Euro Account. Skipped: Apr 2026, May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records).',
      'Nov 1-13, 2026 (EUR) compared with the same days in 4 earlier months with recorded transactions (Jul 2026, Aug 2026, Sep 2026 and Oct 2026). A month in progress is checked for increases only. Accounts compared: Euro Account. Skipped: May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records).',
    ]);
  });

  it('states the months actually used, the accounts, the median and the change', () => {
    const all = v.cards[0]!;
    expect(all.periodText).toBe('October 2026');
    expect(all.history).toEqual([{ label: 'Jul 2026', amountText: '$500.00' }, { label: 'Aug 2026', amountText: '$1,300.00' }, { label: 'Sep 2026', amountText: '$500.00' }]);
    expect(all.accountsText).toBe('Accounts compared: Checking and Visa.');
    expect(all.skippedText).toBe('Skipped: Apr 2026, May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records).');
    expect(all.sentence).toBe('All recorded spending in October 2026 was $730.00, $230.00 (46%) more than the median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): $500.00.');
    expect(v.cards.find((c) => c.title === 'Groceries')!.sentence).toBe('Recorded spending in Groceries in October 2026 was $500.00, $100.00 (25%) more than the median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): $400.00.');
    expect(v.cards.find((c) => c.title === 'Uncategorized')!.sentence).toBe('Uncategorized recorded spending in October 2026 was $80.00, $80.00 more than the median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): $0.00.');
    expect(v.cards.find((c) => c.title === 'Costco')!.sentence).toBe('Recorded spending with Costco in October 2026 was $150.00, $150.00 more than the median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): $0.00.');
    expect(JSON.stringify(v)).not.toMatch(/complete month|verified/i);
  });

  it('a category with no spending in months the accounts did record is a real $0 (Household: Jul–Sep $0.00)', () => {
    expect(v.cards.find((c) => c.title === 'Household')!.history.map((h) => h.amountText)).toEqual(['$0.00', '$0.00', '$0.00']);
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

  it('a transfer-only account (Savings) never limits or joins a comparison', () => {
    expect(v.checked.join(' ')).not.toContain('Savings');
  });

  it('a payee with the same figures as its category is not listed twice (Misc Shop = Uncategorized)', () => {
    expect(v.cards.some((c) => c.title === 'Misc Shop')).toBe(false);
  });

  it('currencies stay separate: the euro change is in euros, marked, and never mixed with dollars', () => {
    const eur = v.cards.find((c) => c.currency === 'EUR')!;
    expect(eur.currencyNote).toBe('Amounts in EUR');
    expect(eur.accountsText).toBe('Accounts compared: Euro Account.');
    expect(JSON.stringify(eur)).not.toContain('$');
    for (const c of v.cards.filter((x) => x.currency === 'USD')) expect(JSON.stringify(c)).not.toContain('€');
  });
});

describe('this month so far (Nov 1-13)', () => {
  it('an increase is reported: an extra $200 of Groceries on Nov 9 → $400 vs a $200 median (Checking, Jul–Oct days 1–13)', () => {
    const d = ws();
    const extra = { ...d.transactions.find((t) => t.date === '2026-11-05')!, id: 'sp_extra', date: '2026-11-09' } as Transaction;
    const v = buildSpendingView(inputOf({ ...d, transactions: [...d.transactions, extra] }));
    const mtd = v.cards.filter((c) => c.comparison === 'month_to_date');
    expect(mtd.map((c) => [c.title, c.periodText, c.amountText, c.medianText, c.changeText, c.accountsText])).toEqual([
      ['All recorded spending', 'Nov 1-13, 2026', '$400.00', '$200.00', '+$200.00 (+100%)', 'Accounts compared: Checking.'],
    ]); // Groceries and Market have the same figures: listed once
    expect(mtd[0]!.history.map((h) => [h.label, h.amountText])).toEqual([['Jul 1-13, 2026', '$200.00'], ['Aug 1-13, 2026', '$200.00'], ['Sep 1-13, 2026', '$200.00'], ['Oct 1-13, 2026', '$200.00']]);
  });
  it('a decrease is never claimed for a month in progress: Market only $20.00 so far (vs $200.00) → nothing', () => {
    const d = ws();
    const v = buildSpendingView(inputOf({ ...d, transactions: d.transactions.map((t) => (t.date === '2026-11-05' ? { ...t, amountCents: -2000 } : t)) }));
    expect(v.cards.some((c) => c.comparison === 'month_to_date')).toBe(false);
    expect(v.checked[1]).toContain('A month in progress is checked for increases only.');
  });
  it('fewer than 7 days into the month: no comparison of this month yet', () => {
    const v = buildSpendingView(inputOf(ws(), '2026-11-06'));
    expect(v.checked.some((c) => c.startsWith('Nov'))).toBe(false);
  });
});

describe('the audit cases B–F (sample data, Fri, Nov 13, 2026)', () => {
  const s = base();
  it('A. sample as it is: compared, no change; the new Visa (first month October) is left out, so only increases are claimed', () => {
    const v = buildSpendingView(inputOf(s));
    expect([v.state, v.cards.length]).toEqual(['none', 0]);
    expect(v.checked[0]).toBe('October 2026 compared with 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026). Accounts compared: Everyday Checking. Skipped: Apr 2026, May 2026 and Jun 2026 (no recorded transactions in these accounts, or an account’s first month of records). Not included: Visa Card (no recorded transactions in every period compared, or its first month of records). Only increases are reported: Visa Card also has recorded spending in October 2026 that isn’t part of this comparison, so a lower amount could just mean spending moved there.');
  });
  it('B. records end Oct 31: November is not compared, no −100% cards', () => {
    const v = buildSpendingView(inputOf(withTx(s, (t) => t.date < '2026-11-01')));
    expect(v.cards.filter((c) => c.comparison === 'month_to_date')).toEqual([]);
    expect(v.cards.some((c) => c.direction === 'down')).toBe(false);
    expect(v.checked[1]).toBe('Nov 1-13, 2026 not compared: no account has recorded transactions in it and in 3 of the 6 months before it (an account’s first month of records doesn’t count).');
  });
  it('C. records end Sep 30: unrecorded October and November are not read as $0 — nothing is compared', () => {
    const v = buildSpendingView(inputOf(withTx(s, (t) => t.date < '2026-10-01')));
    expect([v.state, v.cards.length]).toEqual(['insufficient_history', 0]);
    expect(v.checked.map((c) => c.split(':')[0])).toEqual(['October 2026 not compared', 'Nov 1-13, 2026 not compared']);
  });
  it('D. nothing recorded in July and August: those months are skipped, not $0 — too few left, so no false increase', () => {
    const v = buildSpendingView(inputOf(withTx(s, (t) => t.date < '2026-07-01' || t.date >= '2026-09-01')));
    expect([v.state, v.cards.length]).toEqual(['insufficient_history', 0]);
  });
  it('E. a new account in October ($600 of purchases): left out, its spending not compared with months it never recorded', () => {
    const chk = s.accounts.find((a) => a.name === 'Everyday Checking')!;
    const base0 = s.transactions.find((t) => t.accountId === chk.id && t.kind === 'expense' && !t.occurrenceRef && !t.transferGroupId)!;
    const card: Account = { ...chk, id: 'acct_store', name: 'Store Card', type: 'credit_card', openingDate: '2026-10-01', openingBalanceCents: 0, spendable: false };
    const buys = ['2026-10-03', '2026-10-09', '2026-10-17', '2026-10-24'].map((date, i) => ({ ...base0, id: `st_${i}`, accountId: card.id, date, amountCents: -15000, merchant: 'Department Store', occurrenceRef: undefined }) as Transaction);
    const v = buildSpendingView(inputOf({ ...s, accounts: [...s.accounts, card], transactions: [...s.transactions, ...buys] }));
    expect([v.state, v.cards.length]).toEqual(['none', 0]);
    expect(v.checked[0]).toContain('Accounts compared: Everyday Checking. ');
    expect(v.checked[0]).toContain('Not included: Visa Card and Store Card');
    expect(v.checked[0]).toContain('Only increases are reported: Visa Card and Store Card also have recorded spending in October 2026');
  });
  it('F. an account whose first record is on the 1st: that first month still doesn\'t count', () => {
    // fixture records from Jul 1: Checking's first month is July, so October has only Aug and Sep before it
    const d = ws();
    const kept = d.transactions.filter((t) => t.date >= '2026-07-01').sort((a, b) => (a.date < b.date ? -1 : 1));
    kept[0] = { ...kept[0]!, date: '2026-07-01' };
    const v = buildSpendingView(inputOf({ ...d, transactions: kept }));
    expect(v.checked[0]).toBe('October 2026 not compared: no account has recorded transactions in it and in 3 of the 6 months before it (an account’s first month of records doesn’t count).');
    expect(v.checked[1]).toContain('Nov 1-13, 2026 compared with the same days in 3 earlier months with recorded transactions (Aug 2026, Sep 2026 and Oct 2026).');
    expect(v.cards.some((c) => c.periodText === 'October 2026')).toBe(false);
  });
  it('F. started Aug 20, only the Aug 1 rent back-filled: August is the first month, so nothing is compared', () => {
    const v = buildSpendingView(inputOf(withTx(s, (t) => t.date >= '2026-08-20' || t.date === '2026-08-01')));
    expect([v.state, v.cards.length]).toEqual(['insufficient_history', 0]);
  });
});

describe('accounts with different histories', () => {
  it('an account with a shorter history is left out of the comparison; the others still compare; only increases claimed', () => {
    const d = ws();
    const wallet: Account = { ...d.accounts[0]!, id: 'wallet', name: 'Wallet', type: 'cash' };
    const t0 = d.transactions[0]!;
    const cash = [{ ...t0, id: 'w1', accountId: 'wallet', date: '2026-09-12', amountCents: -4000, merchant: 'Kiosk', categoryId: null }, { ...t0, id: 'w2', accountId: 'wallet', date: '2026-10-12', amountCents: -30000, merchant: 'Kiosk', categoryId: null }] as Transaction[];
    const v = buildSpendingView(inputOf({ ...d, accounts: [...d.accounts, wallet], transactions: [...d.transactions, ...cash] }));
    const oct = v.cards.filter((c) => c.comparison === 'month' && c.currency === 'USD');
    expect(oct.map((c) => [c.title, c.changeText])).toEqual([['All recorded spending', '+$230.00 (+46%)'], ['Costco', '+$150.00'], ['Groceries', '+$100.00 (+25%)'], ['Uncategorized', '+$80.00'], ['Household', '+$50.00']]); // Wallet's $300 not in it
    expect(oct[0]!.accountsText).toBe('Accounts compared: Checking and Visa.');
    expect(oct[0]!.skippedText).toContain('Not included: Wallet');
    expect(oct[0]!.skippedText).toContain('Only increases are reported: Wallet also has recorded spending in October 2026');
  });
  it('an account missing one month (Visa has nothing in August) is left out rather than read as $0 there; no decrease claimed', () => {
    const d = withTx(ws(), (t) => !(t.accountId === 'visa' && t.date.startsWith('2026-08')));
    const v = buildSpendingView(inputOf(d));
    const oct = v.cards.filter((c) => c.comparison === 'month' && c.currency === 'USD');
    // Checking alone: Market $400 every month; October $400 + Misc Shop $80 = $480 (+20%, not listed); Uncategorized $0 → $80
    expect(oct.map((c) => [c.title, c.amountText, c.medianText])).toEqual([['Uncategorized', '$80.00', '$0.00']]);
    expect(oct[0]!.accountsText).toBe('Accounts compared: Checking.');
    expect(oct[0]!.skippedText).toContain('Not included: Visa');
  });
  it('no account qualifies → insufficient history (not "no change")', () => {
    const d = ws();
    const kept = d.transactions.filter((t) => t.date >= '2026-09-02');
    const v = buildSpendingView(inputOf({ ...d, transactions: kept }));
    expect([v.state, v.monthsWithRecords, v.cards.length]).toEqual(['insufficient_history', 1, 0]);
  });
});

describe('safety', () => {
  it('deterministic', () => {
    const d = base();
    expect(buildSpendingView(inputOf(d))).toEqual(buildSpendingView(inputOf(d)));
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
