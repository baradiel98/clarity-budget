import { describe, expect, it } from 'vitest';
import { budgetSummary, currencyAccountIds, periodTotals } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import { ask, lineText, type AnswerResponse } from '@clarity/ask';
import { applyOps, budgetSplit, buildBudgetView, buildReportsView, createAccount, seedCategories } from '../src';
import { buildMixedCurrencyWorkspace, MIXED, MIXED_TODAY } from './fixtures/mixed-currency';
import { Book } from './fixtures/settlement-harness';

/**
 * Phase 9A (audit M1, M2). Hand-worked values.
 * M1: one definition of Spent: recorded transactions dated today or earlier (posted and pending). Dated later: Planned,
 *     shown separately, never spent. Fixture mixed-currency.ts on Thu, Nov 19: USD groceries 120 + 60 − 20 = 160.00
 *     recorded; the $70.00 Market purchase on Nov 25 is planned; dining 30 + 45 (pending) = 75.00.
 */
const data = buildMixedCurrencyWorkspace();
const usd = currencyAccountIds(data.accounts, 'USD');
const ctx = (d: WorkspaceData, today = MIXED_TODAY) => ({ data: d, today, now: Date.UTC(2026, 10, 19, 12), revision: 'r' });
const say = (q: string, d: WorkspaceData = data) => { const r = ask(q, ctx(d)) as AnswerResponse; expect(r.type).toBe('answer'); return { head: lineText(r.headline, r.facts), lines: r.lines.map((l) => lineText(l, r.facts)), r }; };

describe('M1: Spent means recorded through today, everywhere', () => {
  it('Budget, Reports, the Transactions totals rule and Ask agree on groceries spent ($160.00) and planned ($70.00)', () => {
    const budget = buildBudgetView(data, MIXED_TODAY, '2026-11');
    expect(budget.summary.rows.find((r) => r.categoryId === 'cat_groceries')!.spentCents).toBe(16000);
    expect(budget.plannedByCategory.get('cat_groceries')).toBe(7000);
    const reports = buildReportsView(data, MIXED_TODAY, 6, null);
    expect(reports.categories.find((r) => r.id === 'cat_groceries')!.cents).toBe(16000);
    expect(reports.selectedPoint.spendingCents).toBe(MIXED.usd.nov.spendingCents); // 235.00
    // the Transactions totals rule (web, and mobile since 9A): rows dated today or earlier only
    const nov = data.transactions.filter((t) => t.date >= '2026-11-01' && t.date <= '2026-11-30');
    expect(periodTotals(nov.filter((t) => t.date <= MIXED_TODAY), '0000-01-01', '9999-12-31', usd).spendingCents).toBe(23500);
    expect(say('How much did I spend on groceries this month in USD?').head) // (both currencies have groceries: Ask asks which, as before).toBe('Spending on Groceries in November 2026 (through today): $160.00.');
    const g = say('How much is left in my Groceries budget?');
    expect(g.head).toBe('Groceries in November 2026: $240.00 left (spent $160.00 of $400.00).');
    expect(g.lines).toContain('Also planned later in November 2026: $70.00, dated after today and not spent yet.');
  });

  it('actual + planned = the engine’s whole month (nothing dropped, nothing counted twice); a past month has no planned part', () => {
    const s = budgetSplit(data.categories, data.transactions, '2026-11', MIXED_TODAY, usd);
    const whole = budgetSummary(data.categories, data.transactions, '2026-11-01', '2026-11-30', usd);
    expect(s.actual.spentBudgetedCents + s.plannedBudgetedCents).toBe(whole.spentBudgetedCents);
    expect([s.actualTo, s.plannedFrom]).toEqual([MIXED_TODAY, '2026-11-20']);
    const oct = budgetSplit(data.categories, data.transactions, '2026-10', MIXED_TODAY, usd);
    expect([oct.plannedCents, oct.actual]).toEqual([0, budgetSummary(data.categories, data.transactions, '2026-10-01', '2026-10-31', usd)]);
  });

  it('pending purchases stay in Spent; an archived USD account still counts; EUR is never added', () => {
    const v = buildBudgetView(data, MIXED_TODAY, '2026-11');
    expect(v.summary.rows.find((r) => r.categoryId === 'cat_dining')!.spentCents).toBe(7500); // incl. the pending $45.00
    const archived = { ...data, accounts: data.accounts.map((a) => (a.id === 'usd_chk' ? { ...a, archived: true } : a)) };
    expect(buildBudgetView(archived, MIXED_TODAY, '2026-11').summary).toEqual(v.summary);
    expect(v.currencyNote).toContain('1 EUR account');
  });
});

/**
 * M2: Reports' category list explains purchases, refunds and net, and adds up to the month's spending. December 2026,
 * today Dec 20, USD Checking (and a EUR account whose activity must stay out):
 *   Shopping  purchase 100.00 (Dec 6), refund 20.00 (Dec 7)          → net  80.00
 *   Groceries purchase  50.00 (Dec 3)                                 → net  50.00
 *   Transport purchase  10.00 (Dec 4), refund 10.00 (Dec 5)           → net   0.00 (Phase 10K: was Coffee)
 *   Dining    refund    30.00 (Dec 2) of a November purchase         → net −30.00
 *   + a 200.00 transfer and a EUR groceries purchase (both excluded)
 *   Purchases 160.00 − refunds 60.00 = spending 100.00. Shares of purchases: 62.5 → 63%, 31.25 → 31%, 6.25 → 6%, 0%.
 */
function december() {
  const b = new Book(); b.at('2026-11-01'); b.data = applyOps(b.data, seedCategories(b.ctx()));
  const chk = b.acct('Checking', 'checking', 300000);
  const sav = b.acct('Savings', 'savings', 0);
  const eurAcc = createAccount(b.ctx(), { name: 'Euro', type: 'checking', currentBalanceCents: 100000 }).account;
  b.data = applyOps(b.data, [{ t: 'put', table: 'accounts', value: { ...eurAcc, currency: 'EUR' } }]);
  b.at('2026-12-20');
  const tx = (kind: 'expense' | 'refund', date: string, cents: number, categoryId: string, accountId = chk) => b.add({ kind, accountId, date, amountCents: cents, merchant: `${kind} ${categoryId}`, categoryId } as never);
  b.add({ kind: 'expense', accountId: chk, date: '2026-11-20', amountCents: 3000, merchant: 'Bistro', categoryId: 'cat_dining' });
  tx('refund', '2026-12-02', 3000, 'cat_dining');
  tx('expense', '2026-12-03', 5000, 'cat_groceries');
  tx('expense', '2026-12-04', 1000, 'cat_transport');
  tx('refund', '2026-12-05', 1000, 'cat_transport');
  tx('expense', '2026-12-06', 10000, 'cat_shopping');
  tx('refund', '2026-12-07', 2000, 'cat_shopping');
  tx('expense', '2026-12-08', 99900, 'cat_groceries', eurAcc.id);
  b.add({ kind: 'transfer', accountId: chk, toAccountId: sav, date: '2026-12-09', amountCents: 20000, merchant: 'To savings', categoryId: null } as never);
  return b;
}

describe('M2: categories with refunds, zero and negative nets', () => {
  it('every category is listed with purchases, refunds and net; the list adds up to the month’s spending; shares are of purchases', () => {
    const b = december();
    const v = buildReportsView(b.data, '2026-12-20', 6, null);
    expect(v.selectedPoint.spendingCents).toBe(10000);
    expect(v.categories.map((r) => [r.id, r.purchasesCents, r.refundsCents, r.cents, r.pct, r.barPct])).toEqual([
      ['cat_shopping', 10000, 2000, 8000, 63, 100],
      ['cat_groceries', 5000, 0, 5000, 31, 50],
      ['cat_transport', 1000, 1000, 0, 6, 10],
      ['cat_dining', 0, 3000, -3000, 0, 0],
    ]);
    expect(v.categoryTotals).toEqual({ purchasesCents: 16000, refundsCents: 6000, netCents: 10000 });
    expect(v.categories.reduce((s, r) => s + r.cents, 0)).toBe(v.selectedPoint.spendingCents);
    expect(v.categoryTotals.netCents).toBe(v.selectedPoint.spendingCents);
    expect(v.categories.reduce((s, r) => s + (r.pct ?? 0), 0)).toBe(100);
    expect(v.currencyNote).toContain('1 EUR account');
  });

  it('the refund sits in its own month: November keeps the $30.00 purchase; December shows the −$30.00', () => {
    const b = december();
    const nov = buildReportsView(b.data, '2026-12-20', 6, '2026-11');
    expect(nov.categories.map((r) => [r.id, r.cents])).toEqual([['cat_dining', 3000]]);
    expect(nov.categories[0]!.pct).toBe(100);
  });

  it('a refund-only month: net negative, no purchase share (null), still listed; an empty month lists nothing', () => {
    const b = december();
    b.at('2027-01-20');
    b.add({ kind: 'refund', accountId: b.data.accounts[0]!.id, date: '2027-01-05', amountCents: 2500, merchant: 'Bistro refund', categoryId: 'cat_dining' } as never);
    const jan = buildReportsView(b.data, '2027-01-20', 6, null);
    expect(jan.categories.map((r) => [r.id, r.purchasesCents, r.refundsCents, r.cents, r.pct])).toEqual([['cat_dining', 0, 2500, -2500, null]]);
    expect([jan.categoryTotals.netCents, jan.selectedPoint.spendingCents]).toEqual([-2500, -2500]);
    const empty = buildReportsView({ ...b.data, transactions: [] }, '2027-01-20', 6, null);
    expect([empty.categories, empty.categoryTotals]).toEqual([[], { purchasesCents: 0, refundsCents: 0, netCents: 0 }]);
  });

  it('Budget shows the same nets: dining −$30.00 spent (a refund larger than the month’s purchases), bar empty', () => {
    const b = december();
    const v = buildBudgetView(b.data, '2026-12-20', '2026-12');
    expect(v.summary.rows.find((r) => r.categoryId === 'cat_dining')!.spentCents).toBe(-3000);
    expect(v.summary.rows.find((r) => r.categoryId === 'cat_transport')!.spentCents).toBe(0);
  });
});
