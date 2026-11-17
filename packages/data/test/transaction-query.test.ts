import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@clarity/shared';
import { queryTransactions, type TransactionFilter } from '../src';

/**
 * Phase 7A: the shared transaction search must give exactly the results each Transactions screen gave before the
 * extraction. The two functions below are verbatim copies of the inline code at 0a31be6 (web `Transactions.tsx` rows
 * memo; mobile `(tabs)/transactions.tsx` rows memo) and serve as frozen references.
 */
type Sort = { key: 'date' | 'merchant' | 'amount'; dir: 1 | -1 };
function webBefore(transactions: readonly Transaction[], categories: Map<string, Category>, range: [string, string], accountId: string, categoryId: string, type: 'all' | 'expense' | 'income' | 'transfer', q: string, sort: Sort) {
  const needle = q.trim().toLowerCase();
  const list = transactions.filter((t) => {
    if (t.date < range[0] || t.date > range[1]) return false;
    if (accountId && t.accountId !== accountId) return false;
    if (categoryId === '__none' ? t.categoryId !== null || t.kind === 'transfer' || t.kind === 'adjustment' || (t.splits?.length ?? 0) > 0 : categoryId && t.categoryId !== categoryId && !t.splits?.some((s) => s.categoryId === categoryId)) return false;
    if (type === 'expense' && t.kind !== 'expense' && t.kind !== 'refund') return false;
    if (type === 'income' && t.kind !== 'income') return false;
    if (type === 'transfer' && t.kind !== 'transfer') return false;
    if (needle) {
      const hay = `${t.merchant} ${t.notes} ${t.provenance.rawDescription ?? ''} ${categories.get(t.categoryId ?? '')?.name ?? ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  const dir = sort.dir;
  list.sort((a, b) => {
    if (sort.key === 'amount') return (a.amountCents - b.amountCents) * dir;
    if (sort.key === 'merchant') return a.merchant.localeCompare(b.merchant) * dir;
    return (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt) * dir;
  });
  return list;
}
function mobileBefore(transactions: readonly Transaction[], cats: Map<string, Category>, range: [string, string], q: string) {
  const n = q.trim().toLowerCase();
  return transactions
    .filter((t) => t.date >= range[0]! && t.date <= range[1]! && (!n || `${t.merchant} ${t.notes} ${cats.get(t.categoryId ?? '')?.name ?? ''}`.toLowerCase().includes(n)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
}

// A small deterministic generator (no Math.random), so a failure always reproduces.
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const CATS: Category[] = ['Groceries', 'Dining', 'Household', 'Salary'].map((name, i) => ({ id: `c${i}`, name, group: 'g', icon: 'x', kind: i === 3 ? 'income' : 'expense', archived: false, createdAt: 0, updatedAt: 0 }));
const CMAP = new Map(CATS.map((c) => [c.id, c]));
const MERCHANTS = ['Costco', 'costco wholesale', 'Café Luna', 'Shell', 'Employer Inc', '', 'Amazon'];
const RAW = ['POS COSTCO #12', 'ACH PAYROLL', 'SQ *LUNA', undefined, 'AMZN MKTP'];
function workspace(seed: number, n: number): Transaction[] {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  return Array.from({ length: n }, (_, i) => {
    const kind = pick(['expense', 'expense', 'income', 'refund', 'transfer', 'adjustment'] as const);
    const split = kind === 'expense' && r() < 0.15;
    const amount = (kind === 'income' || kind === 'refund' ? 1 : -1) * (100 + Math.floor(r() * 20000));
    return {
      id: `t${i}`, accountId: pick(['a1', 'a2', 'a3']), date: `2026-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`,
      amountCents: amount, kind, status: r() < 0.1 ? 'pending' : 'confirmed', merchant: pick(MERCHANTS), notes: r() < 0.2 ? 'weekly shop' : '',
      categoryId: kind === 'transfer' || kind === 'adjustment' || split ? null : r() < 0.2 ? null : pick(CATS).id,
      ...(split ? { splits: [{ categoryId: 'c0', amountCents: Math.round(amount / 2) }, { categoryId: 'c2', amountCents: amount - Math.round(amount / 2) }] } : {}),
      provenance: { source: 'manual', ...(r() < 0.6 ? { rawDescription: pick(RAW) } : {}) },
      createdAt: Math.floor(r() * 5), updatedAt: 0,
    } as unknown as Transaction;
  });
}
const ids = (xs: readonly Transaction[]) => xs.map((t) => t.id);

describe('shared transaction search keeps both screens’ results', () => {
  const tx = workspace(7, 600);
  const ranges: [string, string][] = [['0000-01-01', '9999-12-31'], ['2026-03-01', '2026-03-31'], ['2026-06-15', '2026-09-14'], ['2026-12-01', '2026-11-30']];
  const texts = ['', 'costco', '  COSTCO  ', 'payroll', 'luna', 'groceries', 'weekly', 'zzz', 'é'];

  it('web: every combination of range, account, category, type, text and sort', () => {
    let checked = 0;
    for (const range of ranges) for (const accountId of ['', 'a2']) for (const categoryId of ['', 'c0', 'c2', '__none']) for (const type of ['all', 'expense', 'income', 'transfer'] as const)
      for (const q of texts) for (const sort of [{ key: 'date', dir: -1 }, { key: 'date', dir: 1 }, { key: 'merchant', dir: 1 }, { key: 'amount', dir: -1 }] as Sort[]) {
        const f: TransactionFilter = { from: range[0], to: range[1], accountId, categoryId, type, text: q, searchRawDescription: true, sort };
        expect(ids(queryTransactions(tx, CMAP, f))).toEqual(ids(webBefore(tx, CMAP, range, accountId, categoryId, type, q, sort)));
        checked++;
      }
    expect(checked).toBe(4 * 2 * 4 * 4 * 9 * 4);
  });

  it('mobile: range and text only, newest first; the raw bank description is NOT searched', () => {
    for (const range of ranges) for (const q of texts) expect(ids(queryTransactions(tx, CMAP, { from: range[0], to: range[1], text: q }))).toEqual(ids(mobileBefore(tx, CMAP, range, q)));
    // "payroll" appears only in raw descriptions: web finds it, mobile doesn't (unchanged behaviour on both screens)
    const web = queryTransactions(tx, CMAP, { text: 'payroll', searchRawDescription: true });
    expect(web.length).toBeGreaterThan(0);
    expect(queryTransactions(tx, CMAP, { text: 'payroll' })).toEqual(mobileBefore(tx, CMAP, ['0000-01-01', '9999-12-31'], 'payroll'));
    expect(queryTransactions(tx, CMAP, { text: 'payroll' }).length).toBeLessThan(web.length);
  });

  it('accepts a category list as well as a map; never changes the input', () => {
    const before = JSON.stringify(tx);
    expect(ids(queryTransactions(tx, CATS, { text: 'groceries' }))).toEqual(ids(queryTransactions(tx, CMAP, { text: 'groceries' })));
    expect(JSON.stringify(tx)).toBe(before);
  });
});
