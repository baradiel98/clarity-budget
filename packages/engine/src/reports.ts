import { addDays, endOfMonth, maxISO, type Account, type Category, type Cents, type CurrencyCode, type ID, type ISODate, type Transaction, tr } from '@clarity/shared';
import { accountBalance, isCashAccount } from './balances';

export interface PeriodTotals {
  incomeCents: Cents;
  /** Expenses minus refunds, as a positive number. */
  spendingCents: Cents;
  netCents: Cents;
  count: number;
}

/**
 * Income and spending for [from, to]. Transfers and balance adjustments are never income or spending.
 * Credit-card purchases count as spending when they happen; the card payment is a transfer, so
 * nothing is counted twice.
 */
export function periodTotals(transactions: readonly Transaction[], from: ISODate, to: ISODate, accountIds?: ReadonlySet<ID>): PeriodTotals {
  let income = 0;
  let spending = 0;
  let count = 0;
  for (const t of transactions) {
    if (t.date < from || t.date > to) continue;
    if (accountIds && !accountIds.has(t.accountId)) continue;
    if (t.kind === 'income') income += t.amountCents;
    else if (t.kind === 'expense') spending += -t.amountCents;
    else if (t.kind === 'refund') spending -= t.amountCents;
    else continue;
    count++;
  }
  return { incomeCents: income, spendingCents: spending, netCents: income - spending, count };
}

/**
 * Spending per category (splits respected; refunds reduce their category).
 * Phase 8A: `accountIds` limits it to those accounts (use `currencyAccountIds` so one currency is never added to another).
 */
export function spendingByCategory(transactions: readonly Transaction[], from: ISODate, to: ISODate, accountIds?: ReadonlySet<ID>): Map<ID | null, Cents> {
  const out = new Map<ID | null, Cents>();
  const add = (k: ID | null, v: Cents) => out.set(k, (out.get(k) ?? 0) + v);
  for (const t of transactions) {
    if (t.date < from || t.date > to) continue;
    if (accountIds && !accountIds.has(t.accountId)) continue;
    if (t.kind !== 'expense' && t.kind !== 'refund') continue;
    if (t.splits && t.splits.length) for (const s of t.splits) add(s.categoryId, -s.amountCents);
    else add(t.categoryId, -t.amountCents);
  }
  return out;
}

/** Merchant memory: most recent category used per merchant key. */
export function buildMerchantMemory(transactions: readonly Transaction[], keyOf: (m: string) => string): Map<string, { categoryId: ID | null; accountId: ID }> {
  const sorted = [...transactions].filter((t) => t.kind === 'expense' || t.kind === 'income' || t.kind === 'refund').sort((a, b) => (a.updatedAt - b.updatedAt));
  const mem = new Map<string, { categoryId: ID | null; accountId: ID }>();
  for (const t of sorted) {
    const k = keyOf(t.merchant);
    if (k && t.categoryId) mem.set(k, { categoryId: t.categoryId, accountId: t.accountId });
  }
  return mem;
}

export interface MonthPoint {
  /** 'YYYY-MM' */
  month: string;
  incomeCents: Cents;
  spendingCents: Cents;
  netCents: Cents;
  count: number;
}

/** The `count` months ending with the month of `end`, oldest first. */
export function monthsEnding(end: ISODate, count: number): string[] {
  let y = Number(end.slice(0, 4));
  let m = Number(end.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.unshift(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

/**
 * Income, spending and net per month. Same rules as periodTotals (transfers and adjustments excluded).
 * Phase 8A: `accountIds` limits it to those accounts (use `currencyAccountIds`).
 */
export function monthlySeries(transactions: readonly Transaction[], months: readonly string[], upTo?: ISODate, accountIds?: ReadonlySet<ID>): MonthPoint[] {
  return months.map((month) => {
    const from = `${month}-01`;
    const last = endOfMonth(from);
    const t = periodTotals(transactions, from, upTo && upTo < last ? upTo : last, accountIds);
    return { month, incomeCents: t.incomeCents, spendingCents: t.spendingCents, netCents: t.netCents, count: t.count };
  });
}

export interface BudgetRow {
  categoryId: ID;
  name: string;
  group: string;
  icon: string;
  budgetCents: Cents | null;
  /** Expenses minus refunds in this category for the period (can be negative if refunds exceed spending). */
  spentCents: Cents;
  /** budget − spent; null when no budget is set. */
  remainingCents: Cents | null;
  over: boolean;
}

export interface BudgetSummary {
  rows: BudgetRow[];
  budgetedCents: Cents;
  /** Spending in categories that have a budget. */
  spentBudgetedCents: Cents;
  /** Spending in categories without a budget, plus uncategorized spending. */
  spentUnbudgetedCents: Cents;
  uncategorizedCents: Cents;
  remainingCents: Cents;
  overCount: number;
}

/**
 * Monthly budget vs actual spending per expense category. Spending uses spendingByCategory,
 * so splits and refunds are respected and transfers / card payments are never counted.
 * Phase 8A: `accountIds` limits it to those accounts (use `currencyAccountIds`: budgets are in the base currency).
 */
export function budgetSummary(categories: readonly Category[], transactions: readonly Transaction[], from: ISODate, to: ISODate, accountIds?: ReadonlySet<ID>): BudgetSummary {
  const spent = spendingByCategory(transactions, from, to, accountIds);
  const rows: BudgetRow[] = [];
  let budgeted = 0;
  let spentBudgeted = 0;
  let spentUnbudgeted = 0;
  let overCount = 0;
  const known = new Set<ID>();
  for (const c of categories) {
    if (c.kind !== 'expense') continue;
    known.add(c.id);
    const s = spent.get(c.id) ?? 0;
    const budget = c.budgetCents ?? null;
    if (c.archived && s === 0 && budget === null) continue;
    const remaining = budget === null ? null : budget - s;
    const over = remaining !== null && remaining < 0;
    if (budget !== null) {
      budgeted += budget;
      spentBudgeted += s;
      if (over) overCount++;
    } else spentUnbudgeted += s;
    rows.push({ categoryId: c.id, name: c.name, group: c.group, icon: c.icon, budgetCents: budget, spentCents: s, remainingCents: remaining, over });
  }
  let uncategorized = 0;
  for (const [id, v] of spent) if (id === null || !known.has(id)) uncategorized += v;
  spentUnbudgeted += uncategorized;
  return { rows, budgetedCents: budgeted, spentBudgetedCents: spentBudgeted, spentUnbudgetedCents: spentUnbudgeted, uncategorizedCents: uncategorized, remainingCents: budgeted - spentBudgeted, overCount };
}

// ─── Phase 8A: one currency at a time ───
// A transaction has no currency of its own: it is in its account's currency. So the accounts whose `currency` is X are
// exactly the transactions that may be added up in X. Transactions on an account that no longer exists are in no
// currency and are never counted. Nothing is converted.

/** The ids of the accounts in `currency` (archived ones included: their history is still that currency's activity). */
export function currencyAccountIds(accounts: readonly Account[], currency: CurrencyCode): ReadonlySet<ID> {
  return new Set(accounts.filter((a) => a.currency === currency).map((a) => a.id));
}

/** What a total counts: spending (expenses, refunds) or income and spending. Transfers and adjustments never count. */
export type CountedActivity = 'spending' | 'income_spending';
const counts = (t: Transaction, what: CountedActivity) => t.kind === 'expense' || t.kind === 'refund' || (what === 'income_spending' && t.kind === 'income');

/**
 * Accounts in another currency than `currency` that have activity of the counted kind in [from, to] (so a total in
 * `currency` leaves something out), grouped by currency, `currency` order as first seen in `accounts`.
 */
export function excludedCurrencyAccounts(
  accounts: readonly Account[], transactions: readonly Transaction[], currency: CurrencyCode, from: ISODate, to: ISODate, what: CountedActivity,
): { currency: CurrencyCode; accountIds: ID[] }[] {
  const other = new Map(accounts.filter((a) => a.currency !== currency).map((a) => [a.id, a]));
  const active = new Set<ID>();
  for (const t of transactions) if (t.date >= from && t.date <= to && other.has(t.accountId) && counts(t, what)) active.add(t.accountId);
  const out = new Map<CurrencyCode, ID[]>();
  for (const a of accounts) if (active.has(a.id)) out.set(a.currency, [...(out.get(a.currency) ?? []), a.id]);
  return [...out].map(([c, ids]) => ({ currency: c, accountIds: ids }));
}

/** "Not included: 1 EUR account (…)" for a total in `currency`; null when nothing in another currency was left out. */
export function excludedCurrencyNote(excluded: readonly { currency: CurrencyCode; accountIds: readonly ID[] }[], currency: CurrencyCode): string | null {
  if (excluded.length === 0) return null;
  const parts = excluded.map((e) => tr(`${e.accountIds.length} ${e.currency} account${e.accountIds.length === 1 ? '' : 's'}`, `${e.accountIds.length} ${e.accountIds.length === 1 ? 'cuenta' : 'cuentas'} en ${e.currency}`));
  const list = parts.length === 1 ? parts[0]! : tr(`${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}`, `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]!}`);
  return tr(`Not included: ${list}. Amounts in other currencies aren’t converted or added to ${currency} totals.`, `No incluido: ${list}. Los montos en otras monedas no se convierten ni se suman a los totales en ${currency}.`);
}

/**
 * Recorded available cash at the end of each day in [from, to]. Starts no earlier than the latest
 * opening date among cash accounts, because balances before an account was added are not known.
 */
export function cashHistory(accounts: readonly Account[], transactions: readonly Transaction[], from: ISODate, to: ISODate, baseCurrency: CurrencyCode): { date: ISODate; cents: Cents }[] {
  const cash = accounts.filter((a) => isCashAccount(a, baseCurrency));
  if (cash.length === 0) return [];
  let start = from;
  for (const a of cash) start = maxISO(start, a.openingDate);
  const out: { date: ISODate; cents: Cents }[] = [];
  for (let d = start; d <= to; d = addDays(d, 1)) {
    let total = 0;
    for (const a of cash) total += accountBalance(a, transactions, d);
    out.push({ date: d, cents: total });
  }
  return out;
}
