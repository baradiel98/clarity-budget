import { beforeEach, describe, expect, it } from 'vitest';
import { accountBalance, buildDashboard, computeSafeToSpend } from '@clarity/engine';
import { buildPreview, csvParser, guessMapping, suggestSignConvention } from '@clarity/import';
import type { WorkspaceData } from '@clarity/shared';
import {
  addTransaction, applyOps, buildBudgetView, buildToReview, CommandError, commitImport, confirmCategories, createAccount, defaultSettings, emptyWorkspace, engineInput, inverseOps,
  migrate, recategorize, seedCategories, toReviewCount, undoImportBatch, updateCategory, updateTransaction, type Ctx, type ImportDecision,
} from '../src';

/**
 * Phase 22 "To review". Checking opened Sep 1 with $1,000.00; today Sep 12, 2026. One earlier purchase by hand,
 * "Corner Store" 10.00 filed under Shopping, so the import remembers it. The statement, by hand:
 *   Sep 5 TRADER JOE'S #552  −64.12  → rule: Groceries
 *   Sep 6 CORNER STORE       −20.00  → memory: Shopping
 *   Sep 7 ZZYX HOLDINGS      −15.00  → nothing matches: no category
 *   Sep 8 PAYROLL ACME     +1800.00  → rule: Paycheck
 */
const NOW = Date.UTC(2026, 8, 12, 12);
const CSV = "Date,Description,Amount\n09/05/2026,TRADER JOE'S #552,-64.12\n09/06/2026,CORNER STORE,-20.00\n09/07/2026,ZZYX HOLDINGS,-15.00\n09/08/2026,PAYROLL ACME,1800.00\n";
let data: WorkspaceData;
let seq = 0;
let today = '2026-09-12';
let acct = '';
const ctx = (now = NOW): Ctx => ({ data, now, today, newId: (p) => `${p}_${++seq}` });
const byRaw = (raw: string) => data.transactions.find((t) => t.provenance.rawDescription === raw)!;
const waiting = () => buildToReview(data);
const errorOf = (f: () => unknown) => { try { f(); } catch (e) { return (e as CommandError).message; } return 'no error'; };

function importCsv(csv: string, edit: (raw: string) => Partial<ImportDecision> = () => ({})) {
  const account = data.accounts.find((a) => a.id === acct)!;
  const table = csvParser.parse(csv);
  const g = guessMapping(table);
  const base = { hasHeader: g.hasHeader, columns: g.columns!, dateFormat: 'MM/DD/YYYY' as const, decimalSeparator: g.decimalSeparator };
  const settings = { ...base, signConvention: suggestSignConvention(table, base, account).convention };
  const preview = buildPreview(table, settings, { account, accounts: data.accounts, transactions: data.transactions, recurring: [], exceptions: [], importBatches: data.importBatches, fileHash: String(++seq), today, categories: data.categories });
  const res = commitImport(ctx(), {
    accountId: acct, fileName: 's.csv', fileHash: String(seq), parserId: 'csv', headerSignature: 'h', delimiter: ',', settings,
    decisions: preview.candidates.map((c) => ({ candidate: c, kind: c.kind as ImportDecision['kind'], categoryId: c.categoryId, merchant: c.merchant, linkOccurrence: false, ...edit(c.rawDescription) })),
    totalRows: 4, excludedCount: 0, duplicateCount: 0, errorCount: 0, reconciliation: null, applyAdjustment: false,
  });
  data = applyOps(data, res.ops);
  return res.batch.id;
}

beforeEach(() => {
  seq = 0; today = '2026-09-01';
  data = emptyWorkspace(defaultSettings(NOW));
  data = applyOps(data, seedCategories(ctx()));
  const a = createAccount(ctx(), { name: 'Checking', type: 'checking', currentBalanceCents: 100000 });
  data = applyOps(data, a.ops); acct = a.account.id;
  today = '2026-09-12';
  data = applyOps(data, addTransaction(ctx(NOW - 1000), { kind: 'expense', accountId: acct, date: '2026-09-02', amountCents: 1000, merchant: 'Corner Store', categoryId: 'cat_shopping' }).ops);
});

describe('To review', () => {
  it('lists every imported row with where its category came from, newest first; entered-by-hand ones never', () => {
    const batch = importCsv(CSV);
    const v = waiting();
    expect(v.count).toBe(4);
    expect(v.uncategorized.map((x) => [x.tx.provenance.rawDescription, x.tx.categoryId, x.why])).toEqual([['ZZYX HOLDINGS', null, 'none']]);
    expect(v.suggested.map((x) => [x.tx.provenance.rawDescription, x.tx.categoryId, x.why])).toEqual([
      ['PAYROLL ACME', 'cat_paycheck', 'rule'], ['CORNER STORE', 'cat_shopping', 'memory'], ["TRADER JOE'S #552", 'cat_groceries', 'rule'],
    ]);
    expect([toReviewCount(data), toReviewCount(data, batch), toReviewCount(data, 'other')]).toEqual([4, 4, 0]);
  });

  it('a category picked during the import is already settled; one cleared during the import still waits', () => {
    importCsv(CSV, (raw) => (raw === 'ZZYX HOLDINGS' ? { categoryId: 'cat_housing' } : raw === 'CORNER STORE' ? { categoryId: null } : {}));
    expect(byRaw('ZZYX HOLDINGS').provenance.categoryReview).toBeUndefined();
    expect(waiting().uncategorized.map((x) => x.tx.provenance.rawDescription)).toEqual(['CORNER STORE']);
    expect(waiting().count).toBe(3);
  });

  it('confirming keeps, changes or leaves out the category, changes nothing else, and undoes exactly', () => {
    importCsv(CSV);
    const before = data;
    const ops = confirmCategories(ctx(NOW + 5), [
      { id: byRaw("TRADER JOE'S #552").id, categoryId: 'cat_groceries' }, { id: byRaw('CORNER STORE').id, categoryId: 'cat_dining' }, { id: byRaw('ZZYX HOLDINGS').id, categoryId: null },
    ]);
    data = applyOps(data, ops);
    expect(waiting().suggested.map((x) => x.tx.provenance.rawDescription)).toEqual(['PAYROLL ACME']);
    expect(waiting().uncategorized).toEqual([]);
    const old = before.transactions.find((t) => t.provenance.rawDescription === 'CORNER STORE')!;
    const { categoryReview, ...provenance } = old.provenance;
    expect(categoryReview).toBe('memory');
    expect(byRaw('CORNER STORE')).toEqual({ ...old, categoryId: 'cat_dining', provenance, updatedAt: NOW + 5 });
    expect(byRaw('ZZYX HOLDINGS').categoryId).toBeNull();
    expect(applyOps(data, inverseOps(before, ops))).toEqual(before);
  });

  it('waiting or confirmed, every figure is the same: 1,000 − 10 − 64.12 − 20 − 15 + 1,800 = 2,690.88; Groceries spent 64.12', () => {
    data = applyOps(data, updateCategory(ctx(), 'cat_groceries', { budgetCents: 10000 }));
    importCsv(CSV);
    const figures = () => ({
      balance: accountBalance(data.accounts[0]!, data.transactions, today), sts: computeSafeToSpend(engineInput(data, today)).cents,
      dash: buildDashboard(engineInput(data, today)).monthEnd.cents, spent: buildBudgetView(data, today, '2026-09').groups.flatMap(([, r]) => r).find((r) => r.categoryId === 'cat_groceries')!.spentCents,
    });
    const f = figures();
    expect([f.balance, f.spent]).toEqual([269088, 6412]);
    data = applyOps(data, confirmCategories(ctx(), waiting().suggested.map((x) => ({ id: x.tx.id, categoryId: x.tx.categoryId }))));
    expect(figures()).toEqual(f);
  });

  it('changing the category moves the spending between budgets', () => {
    importCsv(CSV);
    data = applyOps(data, confirmCategories(ctx(), [{ id: byRaw("TRADER JOE'S #552").id, categoryId: 'cat_dining' }]));
    const spent = (id: string) => buildBudgetView(data, today, '2026-09').groups.flatMap(([, r]) => r).find((r) => r.categoryId === id)?.spentCents ?? 0;
    expect([spent('cat_groceries'), spent('cat_dining')]).toEqual([0, 6412]);
  });

  it('refuses an unknown category (nothing saved) and a list where nothing waits any more', () => {
    importCsv(CSV);
    const id = byRaw('CORNER STORE').id;
    expect(errorOf(() => confirmCategories(ctx(), [{ id, categoryId: 'cat_nope' }]))).toBe('Unknown category.');
    data = applyOps(data, confirmCategories(ctx(), [{ id, categoryId: 'cat_shopping' }]));
    expect(errorOf(() => confirmCategories(ctx(), [{ id, categoryId: 'cat_dining' }, { id: 'gone', categoryId: null }]))).toBe('Nothing left to confirm here.');
    expect(byRaw('CORNER STORE').categoryId).toBe('cat_shopping'); // a stale screen can't overwrite a confirmed one
  });

  it('saving the edit form settles it, unless it still has no category; changing it in bulk settles it too', () => {
    importCsv(CSV);
    const input = (raw: string, categoryId: string | null) => { const t = byRaw(raw); return { kind: 'expense' as const, accountId: acct, date: t.date, amountCents: Math.abs(t.amountCents), merchant: t.merchant, categoryId }; };
    data = applyOps(data, updateTransaction(ctx(), byRaw('CORNER STORE').id, input('CORNER STORE', 'cat_shopping')).ops);
    data = applyOps(data, updateTransaction(ctx(), byRaw('ZZYX HOLDINGS').id, input('ZZYX HOLDINGS', null)).ops);
    expect(waiting().uncategorized.map((x) => x.tx.provenance.rawDescription)).toEqual(['ZZYX HOLDINGS']);
    expect(waiting().suggested).toHaveLength(2);
    expect(byRaw('CORNER STORE').provenance.importBatchId).toBeTruthy(); // the rest of the import record is kept
    data = applyOps(data, recategorize(ctx(), data.transactions.map((t) => t.id), 'cat_dining'));
    expect(waiting().count).toBe(0);
  });

  it('undoing the import empties the list; the mark survives a backup and older data has none', () => {
    const batch = importCsv(CSV);
    const copy = migrate(JSON.parse(JSON.stringify(data)), 1);
    expect(toReviewCount(copy)).toBe(4);
    data = applyOps(data, undoImportBatch(ctx(), batch));
    expect(toReviewCount(data)).toBe(0);
  });

  it('transfers and returned payments never wait: they have no category', () => {
    const s = createAccount(ctx(), { name: 'Savings', type: 'savings', currentBalanceCents: 0 }); data = applyOps(data, s.ops);
    importCsv('Date,Description,Amount\n09/09/2026,ONLINE TRANSFER TO SAVINGS,-50.00\n', () => ({ kind: 'transfer', categoryId: null, otherAccountId: s.account.id }));
    expect(data.transactions.filter((t) => t.kind === 'transfer')).toHaveLength(2);
    expect(toReviewCount(data)).toBe(0);
  });
});
