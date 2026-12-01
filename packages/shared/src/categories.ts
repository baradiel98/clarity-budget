import type { Category } from './types';

/**
 * Default categories. Icons are lucide icon names (same names in lucide-react and lucide-react-native).
 * Phase 10K (owner: "do not record too many categories, take the most famous"): new workspaces start with the 12 most
 * common spending categories (was 22). Existing workspaces keep theirs; anyone can add more in Settings. Coffee goes
 * under Dining out and fuel under Transport (Import and Capture fall back the same way).
 */
export const DEFAULT_CATEGORIES: ReadonlyArray<Omit<Category, 'createdAt' | 'updatedAt' | 'archived'>> = [
  { id: 'cat_groceries', name: 'Groceries', group: 'Everyday', icon: 'shopping-basket', kind: 'expense' },
  { id: 'cat_dining', name: 'Dining out', group: 'Everyday', icon: 'utensils', kind: 'expense' },
  { id: 'cat_transport', name: 'Transport', group: 'Everyday', icon: 'car', kind: 'expense' },
  { id: 'cat_shopping', name: 'Shopping', group: 'Lifestyle', icon: 'shopping-bag', kind: 'expense' },
  { id: 'cat_entertainment', name: 'Entertainment', group: 'Lifestyle', icon: 'clapperboard', kind: 'expense' },
  { id: 'cat_health', name: 'Health', group: 'Lifestyle', icon: 'heart-pulse', kind: 'expense' },
  { id: 'cat_housing', name: 'Rent & mortgage', group: 'Bills', icon: 'house', kind: 'expense' },
  { id: 'cat_utilities', name: 'Utilities', group: 'Bills', icon: 'zap', kind: 'expense' },
  { id: 'cat_internet', name: 'Internet & phone', group: 'Bills', icon: 'wifi', kind: 'expense' },
  { id: 'cat_insurance', name: 'Insurance', group: 'Bills', icon: 'shield', kind: 'expense' },
  { id: 'cat_subscriptions', name: 'Subscriptions', group: 'Bills', icon: 'repeat', kind: 'expense' },
  { id: 'cat_other', name: 'Other', group: 'Other', icon: 'circle-dashed', kind: 'expense' },
  { id: 'cat_paycheck', name: 'Paycheck', group: 'Income', icon: 'briefcase', kind: 'income' },
  { id: 'cat_other_income', name: 'Other income', group: 'Income', icon: 'hand-coins', kind: 'income' },
];

export function defaultCategories(now: number): Category[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c, archived: false, createdAt: now, updatedAt: now }));
}
