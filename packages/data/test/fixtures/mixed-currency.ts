import { addTransaction, applyOps, createAccount, defaultSettings, emptyWorkspace, seedCategories, updateCategory, updateSettings, type Ctx, type Op } from '@clarity/data';
import type { ISODate, WorkspaceData } from '@clarity/shared';

/**
 * Phase 8A: a valid workspace with USD (the base currency) and EUR accounts active in the same months. The account
 * screens can't create a EUR account, so the test changes the currency of an account made by `createAccount` (the
 * only way a foreign-currency account can exist is data written elsewhere, e.g. a future feature or another device).
 * Shared by packages/engine + data tests, the mobile Transactions test and the web e2e (restored from a backup).
 *
 * Today: Thu, Nov 19, 2026. All accounts opened Sep 1, 2026 (every transaction below is after the opening date).
 *
 * USD Everyday (usd_chk):                      EUR Girokonto (eur_chk):
 *   Oct 15  Groceries   expense  −80.00          Oct 16  Dining      expense  −60.00
 *   Oct 20  Paycheck    income  +1,000.00
 *   Nov 3   Paycheck    income  +2,000.00        Nov 4   Gehalt      income  +3,000.00
 *   Nov 5   Market      expense −120.00 (gro)    Nov 6   Markt       expense −200.00 (gro)
 *   Nov 8   Split       expense  −90.00          Nov 9   Split       expense −100.00
 *             groceries 60.00 + dining 30.00                groceries 70.00 + dining 30.00
 *   Nov 10  refund of Nov 5   +20.00 (gro)       Nov 11  refund of Nov 6   +50.00 (gro)
 *   Nov 12  transfer → USD Savings  500.00       Nov 13  transfer → EUR Sparkonto  400.00
 *   Nov 14  Bistro      expense  −45.00 pending  Nov 15  Café        expense  −25.00 pending
 *   Nov 25  Market      expense  −70.00 (planned)
 * USD Cash (usd_cash) and EUR Bargeld (eur_cash): no transactions.
 * Budgets (base currency): Groceries 400.00, Dining out 100.00.
 */
export const MIXED_TODAY: ISODate = '2026-11-19';
export const MIXED_NOW = Date.UTC(2026, 10, 19, 10);
export const MIXED_PASSPHRASE = 'mixed currency test';

/** Hand-calculated (see the table above). Cents. */
export const MIXED = {
  usd: {
    // November through today: income 2,000.00; spending 120 + 90 − 20 + 45 = 235.00; net 1,765.00 (the Nov 25 plan is not recorded yet)
    nov: { incomeCents: 200000, spendingCents: 23500, netCents: 176500, count: 5 },
    // by category: groceries 120 + 60 − 20 = 160.00; dining 30 + 45 = 75.00
    novByCategory: { cat_groceries: 16000, cat_dining: 7500 },
    oct: { incomeCents: 100000, spendingCents: 8000, netCents: 92000, count: 2 },
    // budget (the whole month, as Budget always counted it, so the Nov 25 plan is included): budgeted 500.00;
    // spent groceries 160 + 70 = 230.00, dining 75.00 → 305.00; left 195.00 (groceries 170.00, dining 25.00)
    budget: { budgetedCents: 50000, spentBudgetedCents: 30500, remainingCents: 19500 },
    plannedNovNetCents: -7000,
  },
  eur: {
    // income 3,000.00; spending 200 + 100 − 50 + 25 = 275.00; net 2,725.00
    nov: { incomeCents: 300000, spendingCents: 27500, netCents: 272500, count: 5 },
    novByCategory: { cat_groceries: 22000, cat_dining: 5500 },
    oct: { incomeCents: 0, spendingCents: 6000, netCents: -6000, count: 1 },
  },
  /** What adding both currencies together would wrongly give (the regression): USD + EUR figures. */
  mixedNovSpendingCents: 51000,
} as const;

export function buildMixedCurrencyWorkspace(): WorkspaceData {
  let n = 0;
  const newId = (prefix: string) => `${prefix}_${String(++n).padStart(16, '0')}`;
  let data = emptyWorkspace(defaultSettings(MIXED_NOW));
  const ctx = (today: ISODate = MIXED_TODAY): Ctx => ({ data, now: MIXED_NOW, today, newId });
  const run = (ops: Op[]) => { data = applyOps(data, ops); };
  run(seedCategories(ctx()));
  run(updateCategory(ctx(), 'cat_groceries', { budgetCents: 40000 }));
  run(updateCategory(ctx(), 'cat_dining', { budgetCents: 10000 }));
  const account = (id: string, name: string, type: 'checking' | 'savings' | 'cash', currency: 'USD' | 'EUR', cents: number) => {
    const r = createAccount({ ...ctx('2026-09-01'), newId: () => id }, { name, type, currentBalanceCents: cents });
    run(r.ops.map((op) => (op.t === 'put' && op.table === 'accounts' ? { ...op, value: { ...op.value, currency } } : op)));
  };
  account('usd_chk', 'USD Everyday', 'checking', 'USD', 100000);
  account('usd_sav', 'USD Savings', 'savings', 'USD', 0);
  account('usd_cash', 'USD Cash', 'cash', 'USD', 0);
  account('eur_chk', 'EUR Girokonto', 'checking', 'EUR', 100000);
  account('eur_sav', 'EUR Sparkonto', 'savings', 'EUR', 0);
  account('eur_cash', 'EUR Bargeld', 'cash', 'EUR', 0);
  run(updateSettings(ctx(), { defaultAccountId: 'usd_chk', onboardingComplete: true }));

  const tx = (input: Parameters<typeof addTransaction>[1]) => { const r = addTransaction(ctx(), input); run(r.ops); return r.txs[0]!; };
  // USD
  tx({ kind: 'expense', accountId: 'usd_chk', date: '2026-10-15', amountCents: 8000, merchant: 'Market', categoryId: 'cat_groceries' });
  tx({ kind: 'income', accountId: 'usd_chk', date: '2026-10-20', amountCents: 100000, merchant: 'Paycheck', categoryId: 'cat_paycheck' });
  tx({ kind: 'income', accountId: 'usd_chk', date: '2026-11-03', amountCents: 200000, merchant: 'Paycheck', categoryId: 'cat_paycheck' });
  const usdMarket = tx({ kind: 'expense', accountId: 'usd_chk', date: '2026-11-05', amountCents: 12000, merchant: 'Market', categoryId: 'cat_groceries' });
  tx({ kind: 'expense', accountId: 'usd_chk', date: '2026-11-08', amountCents: 9000, merchant: 'Superstore', categoryId: null, splits: [{ categoryId: 'cat_groceries', amountCents: 6000 }, { categoryId: 'cat_dining', amountCents: 3000 }] });
  tx({ kind: 'refund', accountId: 'usd_chk', date: '2026-11-10', amountCents: 2000, merchant: 'Market', categoryId: 'cat_groceries', refundOfId: usdMarket.id });
  tx({ kind: 'transfer', accountId: 'usd_chk', toAccountId: 'usd_sav', date: '2026-11-12', amountCents: 50000, merchant: '', categoryId: null });
  tx({ kind: 'expense', accountId: 'usd_chk', date: '2026-11-14', amountCents: 4500, merchant: 'Bistro', categoryId: 'cat_dining', status: 'pending' });
  tx({ kind: 'expense', accountId: 'usd_chk', date: '2026-11-25', amountCents: 7000, merchant: 'Market', categoryId: 'cat_groceries' });
  // EUR
  tx({ kind: 'expense', accountId: 'eur_chk', date: '2026-10-16', amountCents: 6000, merchant: 'Trattoria', categoryId: 'cat_dining' });
  tx({ kind: 'income', accountId: 'eur_chk', date: '2026-11-04', amountCents: 300000, merchant: 'Gehalt', categoryId: 'cat_paycheck' });
  const eurMarkt = tx({ kind: 'expense', accountId: 'eur_chk', date: '2026-11-06', amountCents: 20000, merchant: 'Markt', categoryId: 'cat_groceries' });
  tx({ kind: 'expense', accountId: 'eur_chk', date: '2026-11-09', amountCents: 10000, merchant: 'Kaufhaus', categoryId: null, splits: [{ categoryId: 'cat_groceries', amountCents: 7000 }, { categoryId: 'cat_dining', amountCents: 3000 }] });
  tx({ kind: 'refund', accountId: 'eur_chk', date: '2026-11-11', amountCents: 5000, merchant: 'Markt', categoryId: 'cat_groceries', refundOfId: eurMarkt.id });
  tx({ kind: 'transfer', accountId: 'eur_chk', toAccountId: 'eur_sav', date: '2026-11-13', amountCents: 40000, merchant: '', categoryId: null });
  tx({ kind: 'expense', accountId: 'eur_chk', date: '2026-11-15', amountCents: 2500, merchant: 'Café', categoryId: 'cat_dining', status: 'pending' });
  return data;
}
