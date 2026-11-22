import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, defaultSettings, emptyWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { buildUnusualView, isLargeOutlier, isLargeOutlierSorted, type InsightStateLike, type UnusualInput } from '../src';
import { buildUnusualView as referenceView } from './fixtures/unusual-reference';
import { UNUSUAL_TODAY, unusualWorkspace } from './fixtures/unusual';
import { unusualLarge } from './fixtures/unusual-large';
import { buildMixedCurrencyWorkspace, MIXED_TODAY } from '../../data/test/fixtures/mixed-currency';

/**
 * Phase 9C: the optimized buildUnusualView must give EXACTLY what the Phase 6E–9B implementation gave (frozen verbatim
 * in fixtures/unusual-reference.ts, with the frozen Phase 6D helpers it used): every card, id, kind, amount, text,
 * evidence and its order, fingerprints, state, moreCount, dismissed count and keys. Deep equality, nothing rounded.
 */
const of = (d: WorkspaceData, today: string): UnusualInput => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, recurring: d.recurring, today, baseCurrency: d.settings.baseCurrency });
const same = (input: UnusualInput, states?: Parameters<typeof buildUnusualView>[1]) => {
  const want = referenceView(input, states);
  expect(buildUnusualView(input, states)).toEqual(want);
  return want;
};

describe('exactly the same results as before', () => {
  it('the Phase 6E fixture at several dates, sample data, the two-currency workspace, an empty workspace', () => {
    const fx = unusualWorkspace(emptyWorkspace(defaultSettings(0)));
    for (const today of [UNUSUAL_TODAY, '2026-11-01', '2026-11-30', '2026-12-20', '2027-01-15']) same(of(fx, today));
    expect(same(of(fx, UNUSUAL_TODAY)).cards.length).toBeGreaterThan(0);
    for (const today of ['2026-11-13', '2026-11-19']) same(of(buildDemoWorkspace(today, Date.UTC(2026, 10, 19)), today));
    same(of(buildMixedCurrencyWorkspace(), MIXED_TODAY));
    same(of(emptyWorkspace(defaultSettings(0)), '2026-11-13'));
  });

  it('large generated histories with duplicates, new payees, outliers, bursts, scheduled payments and splits', () => {
    for (const [n, today, seed] of [[300, '2026-11-13', 1], [2100, '2026-11-13', 42], [2100, '2026-11-03', 7], [2100, '2026-11-30', 9], [2100, '2027-01-15', 42], [2100, '2026-03-01', 3]] as const) {
      const v = same(unusualLarge(n, today, seed));
      if (n === 2100 && today === '2026-11-13') {
        const kinds = new Set(referenceView(unusualLarge(n, today, seed)).cards.map((c) => c.kind));
        expect([v.cards.length + v.moreCount > 0, kinds.has('duplicate')]).toEqual([true, true]); // the data really exercises it
      }
    }
  });

  it('every kind of finding appears in the test data (so the comparison covers all four rules)', () => {
    const input = unusualLarge(10000, '2026-11-13');
    // every finding, by dismissing what is shown until nothing is left (only 8 are shown per currency)
    const hidden = new Set<string>();
    const kinds = new Set<string>();
    for (let v = referenceView(input); v.cards.length; v = referenceView(input, hidden)) for (const c of v.cards) { hidden.add(c.id); kinds.add(c.kind); }
    expect([...kinds].sort()).toEqual(['duplicate', 'frequency', 'large', 'new_payee']);
  });

  it('dismissals and acknowledgements: session keys and saved records (matching, any and changed fingerprints)', () => {
    const input = unusualLarge(2100, '2026-11-13');
    const first = referenceView(input);
    const ids = [...first.cards.map((c) => c.id), ...first.dismissedKeys];
    expect(ids.length).toBeGreaterThan(3);
    same(input, new Set(ids.filter((_, i) => i % 2 === 0)));
    const records: InsightStateLike[] = first.cards.map((c, i) => ({ insightKey: c.id, status: i % 3 === 0 ? 'acknowledged' : 'dismissed', fingerprint: i % 4 === 0 ? '*' : i % 4 === 1 ? 'changed' : c.fingerprint }));
    same(input, records);
  });

  it('10,000 and 20,100 transactions (the reference takes seconds here; the result is the same)', () => {
    same(unusualLarge(10000, '2026-11-13'));
    same(unusualLarge(20100, '2026-11-13'));
  }, 180_000);

  it('the input order of the records doesn’t matter (as before: sorted by date and id first)', () => {
    const input = unusualLarge(2100, '2026-11-13');
    const reversed = { ...input, transactions: [...input.transactions].reverse() };
    expect(buildUnusualView(reversed)).toEqual(referenceView(input));
  });
});

describe('the sorted-history outlier test equals isLargeOutlier', () => {
  it('random histories (duplicates, zeros, odd and even lengths, values on both sides of the median) and edge cases', () => {
    let seed = 7;
    const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const cases: number[][] = [[0, 0, 0, 0, 0], [100, 100, 100, 100, 100], [1, 2, 3, 4, 5, 6], [5000, 5000, 5001, 4999, 5000, 5000], [0, 10, 0, 10, 0, 10, 0]];
    for (let k = 0; k < 3000; k++) {
      const n = 5 + Math.floor(r() * 60);
      const spread = [100, 5000, 90000][k % 3]!;
      cases.push(Array.from({ length: n }, () => (r() < 0.2 ? 4500 : Math.floor(r() * spread))));
    }
    for (const h of cases) {
      const sorted = [...h].sort((a, b) => a - b);
      for (const amount of [0, Math.max(...h) + 6000, Math.floor(r() * 200000), sorted[sorted.length >> 1]! + 5000]) {
        expect([h, amount, isLargeOutlierSorted(amount, sorted)]).toEqual([h, amount, isLargeOutlier(amount, h)]);
      }
    }
  });
});

