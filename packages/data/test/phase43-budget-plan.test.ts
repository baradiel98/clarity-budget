import { describe, expect, it } from 'vitest';
import { defaultCategories, type WorkspaceData } from '@clarity/shared';
import { applyBudgetPlan, applyOps, defaultSettings, emptyWorkspace, inverseOps, updateCategory, type Ctx } from '../src';

const NOW = Date.UTC(2026, 11, 23, 12);
let seq = 0;
const ctxOf = (data: WorkspaceData): Ctx => ({ data, now: NOW, today: '2026-12-23', newId: (p) => `${p}_${++seq}` });
const budgets = (d: WorkspaceData) => Object.fromEntries(d.categories.filter((c) => c.budgetCents != null).map((c) => [c.name, c.budgetCents]));

describe('Phase 43: saving a budget read from a PDF', () => {
  const start: WorkspaceData = { ...emptyWorkspace(defaultSettings(NOW)), categories: defaultCategories(NOW) };
  const base = applyOps(start, updateCategory(ctxOf(start), 'cat_health', { budgetCents: 5000 }));
  it('adds up the lines of one category, makes a new one once, and leaves the rest alone', () => {
    const next = applyOps(base, applyBudgetPlan(ctxOf(base), [
      { target: { categoryId: 'cat_utilities' }, cents: 9000 }, { target: { categoryId: 'cat_utilities' }, cents: 4500 },
      { target: { newName: 'Dog walker' }, cents: 8000 }, { target: { newName: 'dog walker ' }, cents: 1000 }, { target: { newName: 'Groceries' }, cents: 45000 },
    ]));
    expect(budgets(next)).toEqual({ Health: 5000, Utilities: 13500, 'Dog walker': 9000, Groceries: 45000 });
    expect(next.categories.length).toBe(base.categories.length + 1);
  });
  it('is undone as a whole', () => {
    const ops = applyBudgetPlan(ctxOf(base), [{ target: { categoryId: 'cat_health' }, cents: 1 }, { target: { newName: 'Boat' }, cents: 2 }]);
    expect(budgets(applyOps(applyOps(base, ops), inverseOps(base, ops)))).toEqual({ Health: 5000 });
  });
  it('refuses nothing chosen and an amount below zero', () => {
    expect(() => applyBudgetPlan(ctxOf(base), [])).toThrow('Choose at least one line.');
    expect(() => applyBudgetPlan(ctxOf(base), [{ target: { categoryId: 'cat_health' }, cents: -1 }])).toThrow();
  });
});
