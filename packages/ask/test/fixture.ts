import { defaultSettings, emptyWorkspace } from '@clarity/data';
import type { Account, Category, RecurringItem, Transaction, WorkspaceData } from '@clarity/shared';

/**
 * Phase 7A fixture, small enough to work out by hand. Today is Tue, Nov 17, 2026. Base currency USD.
 *
 * Accounts (opened Aug 31, 2026):
 *   chk   Everyday Checking  checking, spendable   $1,000.00
 *   joint Joint Checking     checking, spendable     $200.00
 *   sav   Savings            savings                $5,000.00
 *   card  Rewards Visa       credit card                $0.00
 *   eur   Euro Account       checking, EUR, spendable €500.00 (another currency: never added to USD figures)
 *
 * Transactions (USD unless noted):
 *   t16 Sep 5   Costco         −100.00 chk  Groceries
 *   t18 Sep 1   Rent          −1,200.00 chk  Housing   (Rent, Sep 1)
 *   t19 Sep 18  Electricity     −88.00 chk  Utilities (Electricity, Sep 18)
 *   t17 Sep 25  Paycheck      +2,000.00 chk  Salary    (Paycheck, Sep 25)
 *   t1  Oct 1   Rent          −1,200.00 chk  Housing   (Rent, Oct 1)
 *   t2  Oct 5   Costco         −150.00 chk  Groceries
 *   t3  Oct 12  Costco          −80.00 card split: Groceries −50.00, Household −30.00
 *   t4  Oct 15  Costco          +20.00 chk  refund of t2, Groceries
 *   t5  Oct 20  card payment    −80.00 chk → +80.00 card (transfer, both legs)
 *   t20 Oct 18  Electricity     −92.00 chk  Utilities (Electricity, Oct 18)
 *   t6  Oct 25  Paycheck      +2,000.00 chk  Salary    (Paycheck, Oct 25)
 *   t7  Oct 28  Coffee            −5.00 chk  Coffee    (payee and category both called "Coffee")
 *   t8  Oct 30  Le Bistro       −€40.00 eur  Dining
 *   t9  Nov 1   Rent          −1,200.00 chk  Housing   (Rent, Nov 1)
 *   t10 Nov 3   Costco          −60.00 chk  Groceries  PENDING
 *   t11 Nov 10  Café Luna       −12.50 card Dining
 *   t14 Nov 5   Le Bistro       −€25.00 eur  Dining
 *   t12 Nov 16  Costco          −30.00 chk  Groceries
 *   t13 Nov 20  Costco         −100.00 chk  Groceries  PLANNED (dated after today)
 *
 * Scheduled: Rent $1,200.00 monthly on the 1st (chk); Paycheck +$2,000.00 monthly on the 25th (chk);
 *            Electricity variable, usual $85.00, monthly on the 18th (chk): the forecast uses the average of the recorded
 *            payments, ($88.00 + $92.00) / 2 = $90.00; Gym, amount unknown, monthly on the 10th (chk), never recorded
 *            (Oct 10 and Nov 10 are past due, within the engine's 62-day look-back).
 * Budgets: Groceries $400.00, Dining $100.00.
 */
export const TODAY = '2026-11-17';
export const NOW = Date.UTC(2026, 10, 17, 12);

const acct = (id: string, name: string, type: Account['type'], openingBalanceCents: number, spendable: boolean, currency = 'USD'): Account =>
  ({ id, name, type, currency, openingBalanceCents, openingDate: '2026-08-31', spendable, archived: false, createdAt: 0, updatedAt: 0 });
const cat = (id: string, name: string, kind: Category['kind'] = 'expense', budgetCents: number | null = null): Category =>
  ({ id, name, group: 'g', icon: 'circle', kind, budgetCents, archived: false, createdAt: 0, updatedAt: 0 });
let created = 0;
const tx = (id: string, accountId: string, date: string, amountCents: number, kind: Transaction['kind'], merchant: string, categoryId: string | null, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, accountId, date, amountCents, kind, status: 'confirmed', merchant, categoryId, notes: '', provenance: { source: 'manual' }, createdAt: ++created, updatedAt: 0, ...extra });
const monthly = (id: string, name: string, kind: RecurringItem['kind'], amount: RecurringItem['amount'], day: number, categoryId: string | null): RecurringItem =>
  ({ id, name, kind, accountId: 'chk', categoryId, schedule: { freq: 'monthly', interval: 1, day, anchor: '2026-09-01' }, amount, weekendRule: 'none', startDate: '2026-09-01', trackFrom: '2026-09-01', paused: false, createdAt: 0, updatedAt: 0 });

export function askWorkspace(): WorkspaceData {
  created = 0;
  const w = emptyWorkspace({ ...defaultSettings(0, 'USD'), onboardingComplete: true, defaultAccountId: 'chk' });
  return {
    ...w,
    accounts: [acct('chk', 'Everyday Checking', 'checking', 100000, true), acct('joint', 'Joint Checking', 'checking', 20000, true), acct('sav', 'Savings', 'savings', 500000, false), acct('card', 'Rewards Visa', 'credit_card', 0, false), acct('eur', 'Euro Account', 'checking', 50000, true, 'EUR')],
    categories: [cat('groc', 'Groceries', 'expense', 40000), cat('dining', 'Dining', 'expense', 10000), cat('house', 'Household'), cat('housing', 'Housing'), cat('coffee', 'Coffee'), cat('util', 'Utilities'), cat('salary', 'Salary', 'income')],
    recurring: [
      monthly('r_rent', 'Rent', 'bill', { type: 'fixed', cents: 120000 }, 1, 'housing'),
      monthly('r_pay', 'Paycheck', 'income', { type: 'fixed', cents: 200000 }, 25, 'salary'),
      monthly('r_elec', 'Electricity', 'bill', { type: 'variable', cents: 8500 }, 18, 'util'),
      monthly('r_gym', 'Gym', 'bill', { type: 'unknown' }, 10, null),
    ],
    transactions: [
      tx('t16', 'chk', '2026-09-05', -10000, 'expense', 'Costco', 'groc'),
      tx('t18', 'chk', '2026-09-01', -120000, 'expense', 'Rent', 'housing', { occurrenceRef: { recurringId: 'r_rent', originalDate: '2026-09-01' } }),
      tx('t19', 'chk', '2026-09-18', -8800, 'expense', 'Electricity', 'util', { occurrenceRef: { recurringId: 'r_elec', originalDate: '2026-09-18' } }),
      tx('t17', 'chk', '2026-09-25', 200000, 'income', 'Paycheck', 'salary', { occurrenceRef: { recurringId: 'r_pay', originalDate: '2026-09-25' } }),
      tx('t1', 'chk', '2026-10-01', -120000, 'expense', 'Rent', 'housing', { occurrenceRef: { recurringId: 'r_rent', originalDate: '2026-10-01' } }),
      tx('t2', 'chk', '2026-10-05', -15000, 'expense', 'Costco', 'groc'),
      tx('t3', 'card', '2026-10-12', -8000, 'expense', 'Costco', null, { splits: [{ categoryId: 'groc', amountCents: -5000 }, { categoryId: 'house', amountCents: -3000 }] }),
      tx('t4', 'chk', '2026-10-15', 2000, 'refund', 'Costco', 'groc', { refundOfId: 't2' }),
      tx('t5a', 'chk', '2026-10-20', -8000, 'transfer', 'Card payment', null, { transferGroupId: 'g1' }),
      tx('t5b', 'card', '2026-10-20', 8000, 'transfer', 'Card payment', null, { transferGroupId: 'g1' }),
      tx('t20', 'chk', '2026-10-18', -9200, 'expense', 'Electricity', 'util', { occurrenceRef: { recurringId: 'r_elec', originalDate: '2026-10-18' } }),
      tx('t6', 'chk', '2026-10-25', 200000, 'income', 'Paycheck', 'salary', { occurrenceRef: { recurringId: 'r_pay', originalDate: '2026-10-25' } }),
      tx('t7', 'chk', '2026-10-28', -500, 'expense', 'Coffee', 'coffee'),
      tx('t8', 'eur', '2026-10-30', -4000, 'expense', 'Le Bistro', 'dining'),
      tx('t9', 'chk', '2026-11-01', -120000, 'expense', 'Rent', 'housing', { occurrenceRef: { recurringId: 'r_rent', originalDate: '2026-11-01' } }),
      tx('t10', 'chk', '2026-11-03', -6000, 'expense', 'Costco', 'groc', { status: 'pending' }),
      tx('t11', 'card', '2026-11-10', -1250, 'expense', 'Café Luna', 'dining'),
      tx('t14', 'eur', '2026-11-05', -2500, 'expense', 'Le Bistro', 'dining'),
      tx('t12', 'chk', '2026-11-16', -3000, 'expense', 'Costco', 'groc'),
      tx('t13', 'chk', '2026-11-20', -10000, 'expense', 'Costco', 'groc'),
    ],
  };
}

export const ctxOf = (data: WorkspaceData = askWorkspace(), more: { revision?: string | null; demo?: boolean; today?: string } = {}) =>
  ({ data, today: more.today ?? TODAY, now: NOW, revision: more.revision === undefined ? 'rev-1' : more.revision, ...(more.demo ? { demo: true } : {}) });
