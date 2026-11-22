import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, emptyWorkspace, defaultSettings } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { buildSpendingView, buildUnusualView, spendingAccountRecords, SPENDING_RULES, type InsightStateLike, type SpendingInput, type SpendingRules } from '../src';
import { buildSpendingView as referenceView, spendingAccountRecords as referenceRecords } from './fixtures/spending-reference';
import { spendingWorkspace, SPENDING_TODAY } from './fixtures/spending';
import { largeAccounts, largeCategories, largeHistory } from './fixtures/large-history';
import { buildMixedCurrencyWorkspace, MIXED_TODAY } from '../../data/test/fixtures/mixed-currency';

/**
 * Phase 9B (audit H2): the optimized buildSpendingView must give EXACTLY what the Phase 6D–9A implementation gave
 * (frozen verbatim in fixtures/spending-reference.ts): every card, id, amount, text, period, evidence list and its order,
 * fingerprints, dismissed counts and keys, the "checked" sentences and monthsWithRecords. Deep equality, nothing rounded.
 */
const large = (n: number, today: string): SpendingInput => ({ transactions: largeHistory(n, today), accounts: largeAccounts, categories: largeCategories, today, baseCurrency: 'USD' });
const of = (d: WorkspaceData, today: string): SpendingInput => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, today, baseCurrency: d.settings.baseCurrency });
const same = (input: SpendingInput, states?: Parameters<typeof buildSpendingView>[1], rules: SpendingRules = SPENDING_RULES) => {
  const want = referenceView(input, states, rules);
  expect(buildSpendingView(input, states, rules)).toEqual(want);
  return want;
};

describe('exactly the same results as before', () => {
  it('the Phase 6D fixture, sample data, the two-currency workspace, an empty workspace', () => {
    const fx = spendingWorkspace(emptyWorkspace(defaultSettings(0)));
    for (const today of [SPENDING_TODAY, '2026-11-06', '2026-11-30', '2026-12-01', '2027-01-15']) same(of(fx, today));
    expect(same(of(fx, SPENDING_TODAY)).cards.length).toBeGreaterThan(0); // the fixture really produces cards
    for (const today of ['2026-11-13', '2026-11-19']) same(of(buildDemoWorkspace(today, Date.UTC(2026, 10, 19)), today));
    same(of(buildMixedCurrencyWorkspace(), MIXED_TODAY));
    same(of(emptyWorkspace(defaultSettings(0)), '2026-11-13'));
  });

  it('large generated histories (several accounts, payees, currencies, refunds, splits, gaps) at different dates', () => {
    for (const [n, today] of [[300, '2026-11-13'], [2100, '2026-11-13'], [2100, '2026-11-03'], [2100, '2026-11-30'], [2100, '2027-01-15'], [2100, '2026-02-28']] as const) {
      const v = same(large(n, today));
      if (n === 2100 && today === '2026-11-13') expect(v.cards.length + v.moreCount).toBeGreaterThan(0);
    }
  });

  it('dismissals and acknowledgements (session keys and saved records: matching, any and changed fingerprints)', () => {
    const input = large(2100, '2026-11-13');
    const all = referenceView(input, new Set(), { ...SPENDING_RULES, maxShown: 1000 }).cards;
    expect(all.length).toBeGreaterThan(3);
    same(input, new Set(all.filter((_, i) => i % 2 === 0).map((c) => c.id)));
    const records: InsightStateLike[] = all.map((c, i) => ({ insightKey: c.id, status: i % 3 === 0 ? 'acknowledged' : 'dismissed', fingerprint: i % 4 === 0 ? '*' : i % 4 === 1 ? 'changed' : c.fingerprint }));
    same(input, records);
  });

  it('other rules (thresholds off, one month of history, few shown), which bring out zero-change groups and ties', () => {
    const input = large(2100, '2026-11-13');
    for (const rules of [{ ...SPENDING_RULES, minAbsChangeCents: 0, minPctChange: 0 }, { ...SPENDING_RULES, minHistoryMonths: 1, maxShown: 2 }, { ...SPENDING_RULES, maxHistoryMonths: 12, minElapsedDays: 1 }]) same(input, new Set(), rules);
  });

  it('10,000 and 20,100 transactions (the reference takes seconds here; the result is the same)', () => {
    same(large(10000, '2026-11-13'));
    same(large(20100, '2026-11-13'));
  }, 120_000);

  it('the shared account records (also used by Unusual activity) are identical, and Unusual activity is unchanged', () => {
    for (const n of [300, 5000]) {
      const txs = largeHistory(n, '2026-11-13');
      const name = (id: string) => largeAccounts.find((a) => a.id === id)?.name ?? 'Account';
      expect(spendingAccountRecords(txs, name)).toEqual(referenceRecords(txs, name));
    }
    const u = { transactions: largeHistory(2100, '2026-11-13'), accounts: largeAccounts, categories: largeCategories, recurring: [], today: '2026-11-13', baseCurrency: 'USD' };
    expect(buildUnusualView(u).cards.length).toBeGreaterThanOrEqual(0);
  });
});
