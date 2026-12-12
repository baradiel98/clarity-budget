import type { Category } from './types';
import { getLocale } from './i18n';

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

/**
 * Phase 20b: Spanish names for the built-in categories (the current 12 + income and the 22 that older workspaces were
 * created with). Category names are stored data, so they are never rewritten; the apps show a built-in category in
 * Spanish only while its stored name is still the untouched English default (a renamed category shows what the user typed).
 */
const BUILTIN_ES: Record<string, { en: string; es: string }> = {
  cat_groceries: { en: 'Groceries', es: 'Supermercado' },
  cat_dining: { en: 'Dining out', es: 'Restaurantes' },
  cat_coffee: { en: 'Coffee', es: 'Café' },
  cat_transport: { en: 'Transport', es: 'Transporte' },
  cat_fuel: { en: 'Fuel', es: 'Gasolina' },
  cat_shopping: { en: 'Shopping', es: 'Compras' },
  cat_entertainment: { en: 'Entertainment', es: 'Entretenimiento' },
  cat_health: { en: 'Health', es: 'Salud' },
  cat_personal: { en: 'Personal care', es: 'Cuidado personal' },
  cat_gifts: { en: 'Gifts', es: 'Regalos' },
  cat_travel: { en: 'Travel', es: 'Viajes' },
  cat_housing: { en: 'Rent & mortgage', es: 'Renta e hipoteca' },
  cat_utilities: { en: 'Utilities', es: 'Servicios' },
  cat_internet: { en: 'Internet & phone', es: 'Internet y teléfono' },
  cat_insurance: { en: 'Insurance', es: 'Seguros' },
  cat_subscriptions: { en: 'Subscriptions', es: 'Suscripciones' },
  cat_loans: { en: 'Loan payments', es: 'Pagos de préstamos' },
  cat_fees: { en: 'Fees & interest', es: 'Comisiones e intereses' },
  cat_education: { en: 'Education', es: 'Educación' },
  cat_kids: { en: 'Kids & family', es: 'Hijos y familia' },
  cat_pets: { en: 'Pets', es: 'Mascotas' },
  cat_other: { en: 'Other', es: 'Otros' },
  cat_paycheck: { en: 'Paycheck', es: 'Sueldo' },
  cat_other_income: { en: 'Other income', es: 'Otros ingresos' },
};
const GROUP_ES: Record<string, string> = { Everyday: 'Día a día', Lifestyle: 'Estilo de vida', Bills: 'Facturas', Other: 'Otros', Income: 'Ingresos', Custom: 'Personalizadas' };

/** The category as the current language shows it (same object when nothing changes). Display only: never persist the result. */
export function localizedCategory<C extends Pick<Category, 'id' | 'name' | 'group'>>(c: C): C {
  if (getLocale() !== 'es') return c;
  const b = BUILTIN_ES[c.id];
  const name = b && c.name === b.en ? b.es : c.name;
  const group = GROUP_ES[c.group] ?? c.group;
  return name === c.name && group === c.group ? c : { ...c, name, group };
}
