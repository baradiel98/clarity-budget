import { describe, expect, it } from 'vitest';
import {
  budgetSummary, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, monthlySeries, periodTotals, spendingByCategory,
} from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace } from '../src';
import { buildMixedCurrencyWorkspace, MIXED, MIXED_TODAY } from './fixtures/mixed-currency';

/**
 * Phase 8A: Budget, Reports and Transactions totals add up one currency at a time. Expected values are hand-calculated in
 * fixtures/mixed-currency.ts. If any report function goes back to adding every account together, the EUR amounts land in
 * the USD figures and these tests fail (the "mixed" sums are asserted to be different).
 */
const data = buildMixedCurrencyWorkspace();
const usd = currencyAccountIds(data.accounts, 'USD');
const eur = currencyAccountIds(data.accounts, 'EUR');
const NOV = ['2026-11-01', MIXED_TODAY] as const;
const OCT = ['2026-10-01', '2026-10-31'] as const;
const obj = (m: Map<string | null, number>) => Object.fromEntries([...m].filter(([, v]) => v !== 0));

describe('the fixture is a valid two-currency workspace', () => {
  it('USD and EUR accounts (incl. empty ones), refunds, splits, transfers and pending items in both, in the same months', () => {
    expect(data.settings.baseCurrency).toBe('USD');
    expect(data.accounts.map((a) => [a.id, a.currency])).toEqual([
      ['usd_chk', 'USD'], ['usd_sav', 'USD'], ['usd_cash', 'USD'], ['eur_chk', 'EUR'], ['eur_sav', 'EUR'], ['eur_cash', 'EUR'],
    ]);
    for (const ids of [usd, eur]) {
      const mine = data.transactions.filter((t) => ids.has(t.accountId));
      for (const k of ['income', 'expense', 'refund', 'transfer'] as const) expect(mine.some((t) => t.kind === k)).toBe(true);
      expect(mine.some((t) => t.splits?.length)).toBe(true);
      expect(mine.some((t) => t.status === 'pending')).toBe(true);
    }
    expect(data.transactions.some((t) => t.accountId === 'usd_cash' || t.accountId === 'eur_cash')).toBe(false);
    expect([...usd]).toEqual(['usd_chk', 'usd_sav', 'usd_cash']);
    expect([...eur]).toEqual(['eur_chk', 'eur_sav', 'eur_cash']);
  });
});

describe('each report function, limited to one currency', () => {
  it('periodTotals: USD only, EUR only; the two are never added', () => {
    expect(periodTotals(data.transactions, ...NOV, usd)).toEqual(MIXED.usd.nov);
    expect(periodTotals(data.transactions, ...NOV, eur)).toEqual(MIXED.eur.nov);
    expect(periodTotals(data.transactions, ...OCT, usd)).toEqual(MIXED.usd.oct);
    // the regression this guards against: all accounts together
    expect(periodTotals(data.transactions, ...NOV).spendingCents).toBe(MIXED.mixedNovSpendingCents);
    expect(MIXED.usd.nov.spendingCents).not.toBe(MIXED.mixedNovSpendingCents);
  });

  it('spendingByCategory: splits in their own categories, refunds reduce theirs, one currency', () => {
    expect(obj(spendingByCategory(data.transactions, ...NOV, usd))).toEqual(MIXED.usd.novByCategory);
    expect(obj(spendingByCategory(data.transactions, ...NOV, eur))).toEqual(MIXED.eur.novByCategory);
    // unfiltered = 160 + 220 groceries: the mixed figure
    expect(spendingByCategory(data.transactions, ...NOV).get('cat_groceries')).toBe(38000);
  });

  it('monthlySeries: every month in USD only (planned Nov 25 not counted: upTo today)', () => {
    const s = monthlySeries(data.transactions, ['2026-10', '2026-11'], MIXED_TODAY, usd);
    expect(s).toEqual([{ month: '2026-10', ...MIXED.usd.oct }, { month: '2026-11', ...MIXED.usd.nov }]);
    expect(monthlySeries(data.transactions, ['2026-10', '2026-11'], MIXED_TODAY, eur)).toEqual([{ month: '2026-10', ...MIXED.eur.oct }, { month: '2026-11', ...MIXED.eur.nov }]);
    expect(monthlySeries(data.transactions, ['2026-11'], MIXED_TODAY)[0]!.spendingCents).toBe(MIXED.mixedNovSpendingCents);
  });

  it('budgetSummary: base-currency budgets against base-currency spending only', () => {
    const b = budgetSummary(data.categories, data.transactions, '2026-11-01', '2026-11-30', usd);
    expect({ budgetedCents: b.budgetedCents, spentBudgetedCents: b.spentBudgetedCents, remainingCents: b.remainingCents }).toEqual(MIXED.usd.budget);
    const row = (id: string) => b.rows.find((r) => r.categoryId === id)!;
    // Nov 25 planned groceries (−70.00) is inside the month: Budget counts the whole month, as before (unchanged semantics)
    expect([row('cat_groceries').spentCents, row('cat_groceries').remainingCents]).toEqual([23000, 17000]);
    expect([row('cat_dining').spentCents, row('cat_dining').remainingCents]).toEqual([7500, 2500]);
    expect(b.overCount).toBe(0);
    // mixed: groceries 230 + 220 = 450 > 400 budget: a false "over budget"
    const mixed = budgetSummary(data.categories, data.transactions, '2026-11-01', '2026-11-30');
    expect(mixed.rows.find((r) => r.categoryId === 'cat_groceries')!.over).toBe(true);
  });

  it('transfers never become spending or income, in either currency', () => {
    const transfersOnly = data.transactions.filter((t) => t.kind === 'transfer');
    expect(transfersOnly).toHaveLength(4); // two legs per transfer
    for (const ids of [usd, eur]) expect(periodTotals(transfersOnly, ...NOV, ids)).toEqual({ incomeCents: 0, spendingCents: 0, netCents: 0, count: 0 });
  });

  it('a transaction whose account no longer exists is in no currency and is never counted', () => {
    const orphan = { ...data.transactions.find((t) => t.merchant === 'Bistro')!, id: 'orphan', accountId: 'gone' };
    expect(periodTotals([...data.transactions, orphan], ...NOV, usd)).toEqual(MIXED.usd.nov);
  });

  it('an archived base-currency account still counts (its history is that currency’s activity)', () => {
    const archived: WorkspaceData = { ...data, accounts: data.accounts.map((a) => (a.id === 'usd_chk' ? { ...a, archived: true } : a)) };
    expect(periodTotals(archived.transactions, ...NOV, currencyAccountIds(archived.accounts, 'USD'))).toEqual(MIXED.usd.nov);
  });
});

describe('what was left out, and the note', () => {
  it('only other-currency accounts with counted activity in the period; transfer-only and empty accounts are not listed', () => {
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', ...NOV, 'income_spending')).toEqual([{ currency: 'EUR', accountIds: ['eur_chk'] }]);
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', ...NOV, 'spending')).toEqual([{ currency: 'EUR', accountIds: ['eur_chk'] }]);
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'EUR', ...NOV, 'income_spending')).toEqual([{ currency: 'USD', accountIds: ['usd_chk'] }]);
    // Oct 17–31: EUR has nothing; Nov 13 only the EUR transfer: nothing left out
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', '2026-10-17', '2026-10-31', 'income_spending')).toEqual([]);
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', '2026-11-13', '2026-11-13', 'income_spending')).toEqual([]);
    // income only counts where income is part of the total
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', '2026-11-04', '2026-11-04', 'spending')).toEqual([]);
    expect(excludedCurrencyAccounts(data.accounts, data.transactions, 'USD', '2026-11-04', '2026-11-04', 'income_spending')).toEqual([{ currency: 'EUR', accountIds: ['eur_chk'] }]);
  });

  it('wording: counts per currency, singular and plural; nothing to say → null', () => {
    expect(excludedCurrencyNote([{ currency: 'EUR', accountIds: ['a'] }], 'USD')).toBe('Not included: 1 EUR account. Amounts in other currencies aren’t converted or added to USD totals.');
    expect(excludedCurrencyNote([{ currency: 'EUR', accountIds: ['a', 'b'] }, { currency: 'GBP', accountIds: ['c'] }, { currency: 'JPY', accountIds: ['d'] }], 'USD'))
      .toBe('Not included: 2 EUR accounts, 1 GBP account and 1 JPY account. Amounts in other currencies aren’t converted or added to USD totals.');
    expect(excludedCurrencyNote([], 'USD')).toBeNull();
  });
});

describe('USD-only workspaces: exactly the same results as before', () => {
  it('sample data: each function gives the same figures with the base-currency filter as without it, and nothing is left out', () => {
    const d = buildDemoWorkspace('2026-11-19', Date.UTC(2026, 10, 19));
    const ids = currencyAccountIds(d.accounts, d.settings.baseCurrency);
    expect(ids.size).toBe(d.accounts.length);
    const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    expect(monthlySeries(d.transactions, months, '2026-11-19', ids)).toEqual(monthlySeries(d.transactions, months, '2026-11-19'));
    expect(spendingByCategory(d.transactions, '2026-11-01', '2026-11-19', ids)).toEqual(spendingByCategory(d.transactions, '2026-11-01', '2026-11-19'));
    expect(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30', ids)).toEqual(budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'));
    expect(periodTotals(d.transactions, '0000-01-01', '9999-12-31', ids)).toEqual(periodTotals(d.transactions, '0000-01-01', '9999-12-31'));
    expect(excludedCurrencyAccounts(d.accounts, d.transactions, 'USD', '0000-01-01', '9999-12-31', 'income_spending')).toEqual([]);
  });
});
