import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '@clarity/shared';
import { addTransaction, applyOps, buildDemoWorkspace, paceHeadline, quickAddView, quickCategories, quickShown, quickToFull, type BudgetPace, type QuickDraft } from '../src';

const pace = (spent: number, over: Partial<BudgetPace> = {}): BudgetPace => {
  const budgeted = 60_000, day = 10, dim = 30, even = Math.round((budgeted * day) / dim);
  return { month: '2026-09', daysInMonth: dim, day, budgetedCents: budgeted, thisMonth: [], lastMonth: [], lastMonthLabel: { y: 2026, m: 8 }, spentCents: spent, evenPaceCents: even, underCents: even - spent, lastMonthSameDayCents: 0, ...over };
};
it('the pace sentence: tone, and what is left per day with today included, rounded down', () => {
  expect(paceHeadline(pace(30_000), 'USD')).toMatchObject({ tone: 'fast', title: 'Spending fast', perDayCents: 1428, rest: '$14.28 a day from here' }); // 300.00 over 21 days
  expect(paceHeadline(pace(20_000), 'USD').tone).toBe('on');
  expect(paceHeadline(pace(23_000), 'USD').tone).toBe('on'); // exactly 5% of the budgets
  expect(paceHeadline(pace(23_001), 'USD').tone).toBe('fast');
  expect(paceHeadline(pace(5_000), 'USD').tone).toBe('slow');
  expect(paceHeadline(pace(61_250), 'USD')).toMatchObject({ tone: 'over', perDayCents: null, rest: '$12.50 over through Sep 30' });
  expect(paceHeadline(pace(60_000), 'USD')).toMatchObject({ tone: 'over', title: 'Budgets used up' });
});
it('quick categories: most used in the last 90 days first, archived and income ones left out', () => {
  const cat = (id: string, x = {}) => ({ id, name: id, kind: 'expense', archived: false, ...x });
  const tx = (categoryId: string, date: string) => ({ kind: 'expense', categoryId, date });
  const data = { categories: [cat('a'), cat('b'), cat('old', { archived: true }), cat('pay', { kind: 'income' }), cat('c')], transactions: [tx('c', '2026-09-01'), tx('c', '2026-09-02'), tx('b', '2026-08-30'), tx('a', '2026-01-01'), tx('a', '2026-01-02'), tx('a', '2026-01-03')] } as unknown as WorkspaceData;
  expect(quickCategories(data, '2026-09-03').map((c) => c.id)).toEqual(['c', 'b', 'a']);
});

describe('Quick add rules (both apps)', () => {
  const TODAY = '2026-11-13', NOW = Date.UTC(2026, 10, 13, 12);
  const demo = () => buildDemoWorkspace(TODAY, NOW);
  const draft = (x: Partial<QuickDraft> = {}): QuickDraft => ({ amount: '', categoryId: null, where: '', accountId: null, date: TODAY, notes: '', link: null, ...x });
  const ctx = (data: WorkspaceData) => ({ data, now: NOW, today: TODAY, newId: (p: string) => `${p}_q` });

  it('asks for an amount, then a category or a place; a blank place saves the category name', () => {
    const d = demo();
    expect(quickAddView(d, TODAY, draft()).problem?.field).toBe('amount');
    expect(quickAddView(d, TODAY, draft({ amount: '0' })).problem?.field).toBe('amount');
    expect(quickAddView(d, TODAY, draft({ amount: '5' })).problem?.field).toBe('category');
    const v = quickAddView(d, TODAY, draft({ amount: '5.25', categoryId: 'cat_groceries' }));
    expect(v.problem).toBeNull();
    const [tx] = addTransaction(ctx(d), v.input).txs;
    expect(tx).toMatchObject({ kind: 'expense', amountCents: -525, categoryId: 'cat_groceries', merchant: v.category!.name, date: TODAY, status: 'confirmed' });
  });
  it('a known place brings its category and account; what the person chose wins; an archived account is never used', () => {
    const d = demo();
    const last = [...d.transactions].filter((t) => t.kind === 'expense' && t.categoryId && !t.splits?.length).sort((a, b) => b.updatedAt - a.updatedAt)[0]!;
    const v = quickAddView(d, TODAY, draft({ amount: '5', where: last.merchant }));
    expect([v.category?.id, v.accountId]).toEqual([last.categoryId, last.accountId]);
    const other = d.accounts.find((a) => !a.archived && a.id !== last.accountId)!;
    const mine = quickAddView(d, TODAY, draft({ amount: '5', where: last.merchant, accountId: other.id, categoryId: 'cat_dining' }));
    expect([mine.category?.id, mine.accountId]).toEqual(['cat_dining', other.id]);
    const closed = { ...d, accounts: d.accounts.map((a) => (a.id === last.accountId ? { ...a, archived: true } : a)) };
    expect(quickAddView(closed, TODAY, draft({ amount: '5', where: last.merchant })).accountId).not.toBe(last.accountId);
  });
  it('the same entry again is a possible duplicate, and any change asks again', () => {
    const d = demo();
    const one = draft({ amount: '5.25', categoryId: 'cat_groceries' });
    const after = applyOps(d, addTransaction(ctx(d), quickAddView(d, TODAY, one).input).ops);
    const v = quickAddView(after, TODAY, one);
    expect(v.duplicate).not.toBeNull();
    expect(quickAddView(after, TODAY, { ...one, amount: '9.99' }).key).not.toBe(v.key);
  });
  it('the full form gets only what was typed: no category name as merchant, no expense category on income or a transfer', () => {
    const d = demo();
    const x = draft({ amount: '40', categoryId: 'cat_groceries', notes: 'n' });
    const v = quickAddView(d, TODAY, x);
    expect(quickToFull(d, v, x, 'expense')).toEqual({ kind: 'expense', accountId: v.accountId, date: TODAY, amountCents: 4000, categoryId: 'cat_groceries', notes: 'n' });
    expect(quickToFull(d, v, x, 'income').categoryId).toBe('cat_paycheck');
    expect(quickToFull(d, v, x, 'transfer')).not.toHaveProperty('categoryId');
  });
  it('the chosen category is always among the first ones shown', () => {
    const cats = quickCategories(demo(), TODAY);
    const far = cats.at(-1)!;
    expect(quickShown(cats, far, 8)).toHaveLength(8);
    expect(quickShown(cats, far, 8)).toContain(far);
    expect(quickShown(cats, cats[0]!, 8)).toEqual(cats.slice(0, 8));
  });
});
