import { recurringAmountView, type RecurringAmountView } from '@clarity/data';
import {
  accountBalance, balanceAsOfDate, cashHistory, expandOccurrences, isCashAccount, isHistoryOnly, merchantKey, periodTotals, spendingByCategory,
  type Occurrence,
} from '@clarity/engine';
import { addDays, minISO, type Account, type Cents, type CurrencyCode, type ID, type ISODate, type RecurringItem, type Transaction, type WorkspaceData } from '@clarity/shared';
import type { Period, Scope, TxFilters } from './types';

/**
 * Phase 7A: the deterministic query functions Ask needs that didn't exist yet. Every total comes from an existing engine
 * function (`periodTotals`, `spendingByCategory`, `accountBalance`, `cashHistory`) run on the subset of records the
 * question is about; the functions here only choose that subset and list the transactions behind each total.
 * Reads only. Never combines currencies: every function works on ONE currency's accounts.
 */

/** A refund counts against the payee of the purchase it refunds, when known (the Phase 6D rule). */
export function payeeKeyOf(t: Transaction, byId: ReadonlyMap<ID, Transaction>): string {
  return merchantKey((t.refundOfId ? byId.get(t.refundOfId)?.merchant : undefined) ?? t.merchant);
}

/** Transactions on this currency's accounts that match the filters (no date limit). */
export function scopedTransactions(data: Pick<WorkspaceData, 'accounts' | 'transactions'>, filters: TxFilters, currency: CurrencyCode): Transaction[] {
  const inCurrency = new Set(data.accounts.filter((a) => a.currency === currency).map((a) => a.id));
  const byId = new Map(data.transactions.map((t) => [t.id, t]));
  return data.transactions.filter((t) =>
    inCurrency.has(t.accountId) && (!filters.accountId || t.accountId === filters.accountId) && (!filters.payeeKey || payeeKeyOf(t, byId) === filters.payeeKey));
}

export interface Component { transactionId: ID; cents: Cents }
export interface SpendingResult {
  currency: CurrencyCode;
  period: Period;
  /** The period actually counted: transactions after today are planned, not spending yet. */
  countedTo: ISODate;
  spendingCents: Cents;
  incomeCents: Cents;
  /** Records counted (the engine's own count). */
  count: number;
  /** Every transaction behind each total, with what it adds (complete lists: they add up to the totals). */
  spendingComponents: Component[];
  incomeComponents: Component[];
  pendingCount: number;
  /** Planned (future-dated) transactions in the period that were NOT counted. */
  plannedAfterToday: number;
}

/**
 * Spending and income in a period, with the engine's rules: expenses minus refunds, income as income; transfers (card
 * payments included) and balance adjustments never count; a split purchase counts in each of its categories.
 * With a category, spending is that category's part (`spendingByCategory`) and income is income records filed in it.
 */
export function spendingFor(data: Pick<WorkspaceData, 'accounts' | 'transactions'>, period: Period, filters: TxFilters, currency: CurrencyCode, today: ISODate): SpendingResult {
  const countedTo = minISO(period.to, today);
  const scoped = scopedTransactions(data, filters, currency);
  const inPeriod = scoped.filter((t) => t.date >= period.from && t.date <= countedTo);
  const plannedAfterToday = scoped.filter((t) => t.date > countedTo && t.date <= period.to && (t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income')).length;
  const order = (a: Component, b: Component) => (a.transactionId < b.transactionId ? -1 : a.transactionId > b.transactionId ? 1 : 0);
  if (filters.categoryId) {
    const cat = filters.categoryId;
    const spendingCents = spendingByCategory(inPeriod, period.from, countedTo).get(cat) ?? 0;
    const spendingComponents: Component[] = [];
    for (const t of inPeriod) {
      if (t.kind !== 'expense' && t.kind !== 'refund') continue;
      if (t.splits && t.splits.length) { const part = t.splits.filter((s) => s.categoryId === cat).reduce((a, s) => a - s.amountCents, 0); if (t.splits.some((s) => s.categoryId === cat)) spendingComponents.push({ transactionId: t.id, cents: part }); }
      else if (t.categoryId === cat) spendingComponents.push({ transactionId: t.id, cents: -t.amountCents });
    }
    // income filed in this category (income isn't split in Clarity's model; a split income record is not counted here)
    const incomeTx = inPeriod.filter((t) => t.kind === 'income' && t.categoryId === cat && !t.splits?.length);
    const incomeCents = periodTotals(incomeTx, period.from, countedTo).incomeCents;
    const incomeComponents = incomeTx.map((t) => ({ transactionId: t.id, cents: t.amountCents }));
    const counted = new Set([...spendingComponents, ...incomeComponents].map((c) => c.transactionId));
    return {
      currency, period, countedTo, spendingCents, incomeCents, count: counted.size,
      spendingComponents: spendingComponents.sort(order), incomeComponents: incomeComponents.sort(order),
      pendingCount: inPeriod.filter((t) => counted.has(t.id) && t.status === 'pending').length, plannedAfterToday,
    };
  }
  const totals = periodTotals(inPeriod, period.from, countedTo);
  const spendingComponents = inPeriod.filter((t) => t.kind === 'expense' || t.kind === 'refund').map((t) => ({ transactionId: t.id, cents: -t.amountCents })).sort(order);
  const incomeComponents = inPeriod.filter((t) => t.kind === 'income').map((t) => ({ transactionId: t.id, cents: t.amountCents })).sort(order);
  const counted = new Set([...spendingComponents, ...incomeComponents].map((c) => c.transactionId));
  return {
    currency, period, countedTo, spendingCents: totals.spendingCents, incomeCents: totals.incomeCents, count: totals.count,
    spendingComponents, incomeComponents, pendingCount: inPeriod.filter((t) => counted.has(t.id) && t.status === 'pending').length, plannedAfterToday,
  };
}

/** Two periods side by side (same filters, same currency, same rules). */
export function comparePeriods(data: Pick<WorkspaceData, 'accounts' | 'transactions'>, a: Period, b: Period, filters: TxFilters, currency: CurrencyCode, today: ISODate): { a: SpendingResult; b: SpendingResult } {
  return { a: spendingFor(data, a, filters, currency, today), b: spendingFor(data, b, filters, currency, today) };
}

export type HistoricalLine =
  | { accountId: ID; name: string; type: Account['type']; currency: CurrencyCode; state: 'ok'; cents: Cents }
  /** The date is before the account was added to Clarity: its balance then isn't known. */
  | { accountId: ID; name: string; type: Account['type']; currency: CurrencyCode; state: 'before_opening'; openingDate: ISODate }
  /**
   * Some of the account's transactions on or before that date are kept as history only because they are included in a
   * balance confirmed later; the recorded balance on that earlier date would leave them out, so it isn't shown.
   */
  | { accountId: ID; name: string; type: Account['type']; currency: CurrencyCode; state: 'not_reliable'; confirmedDate: ISODate };

export interface HistoricalBalance {
  date: ISODate;
  scope: Scope;
  lines: HistoricalLine[];
  /** All spendable cash (base currency) at the end of that day, when every spendable account's figure is known. */
  cashCents: Cents | null;
}

/**
 * Recorded balances at the end of a PAST day (never the forecast: `balanceOnDate` turns a past date into today).
 * Same rule as Reports' cash history (`cashHistory` → `accountBalance`): opening balance plus every recorded transaction
 * (pending ones too) dated on or before that day. Accounts are the ones that exist now.
 */
export function balanceHistoryOn(data: Pick<WorkspaceData, 'accounts' | 'transactions' | 'settings'>, date: ISODate, scope: Scope, today: ISODate): HistoricalBalance {
  if (date >= today) throw new Error('balanceHistoryOn is for past dates only');
  const base = data.settings.baseCurrency;
  const accounts = scope.kind === 'account' ? data.accounts.filter((a) => a.id === scope.accountId) : data.accounts.filter((a) => isCashAccount(a, base));
  const lines: HistoricalLine[] = accounts.map((a) => {
    const common = { accountId: a.id, name: a.name, type: a.type, currency: a.currency };
    if (date < a.openingDate) return { ...common, state: 'before_opening', openingDate: a.openingDate };
    const confirmed = balanceAsOfDate(a, data.transactions);
    const hidden = data.transactions.some((t) => t.accountId === a.id && t.date <= date && isHistoryOnly(t, confirmed) && t.date >= a.openingDate);
    if (hidden) return { ...common, state: 'not_reliable', confirmedDate: confirmed };
    return { ...common, state: 'ok', cents: accountBalance(a, data.transactions, date) };
  });
  let cashCents: Cents | null = null;
  if (scope.kind === 'cash' && lines.length && lines.every((l) => l.state === 'ok')) {
    const h = cashHistory(data.accounts, data.transactions, date, date, base);
    cashCents = h.length === 1 ? h[0]!.cents : null;
  }
  return { date, scope, lines, cashCents };
}

export interface ScheduledInfo {
  item: RecurringItem;
  amount: RecurringAmountView;
  /** The next occurrences from today (overdue ones first), at most 3; skipped ones are listed as skipped. */
  next: Occurrence[];
  /** Recent occurrences (in the last 400 days) that were recorded, newest first, at most 3, with the transaction. */
  recent: { occurrence: Occurrence; transaction: Transaction }[];
}

/** A scheduled item's next due dates, recent recorded payments and how its amount is known (fixed, estimate, unknown, card balance). */
export function findScheduled(data: Pick<WorkspaceData, 'recurring' | 'exceptions' | 'transactions'>, recurringId: ID, today: ISODate): ScheduledInfo | null {
  const item = data.recurring.find((r) => r.id === recurringId);
  if (!item) return null;
  const ahead = expandOccurrences([item], data.exceptions, data.transactions, { from: addDays(today, -62), to: addDays(today, 400), today });
  const next = ahead.filter((o) => !o.matchedTxId && (o.date >= today || o.status === 'overdue')).slice(0, 3);
  const past = expandOccurrences([item], data.exceptions, data.transactions, { from: addDays(today, -400), to: today, today });
  const byId = new Map(data.transactions.map((t) => [t.id, t]));
  const recent = past.filter((o) => o.matchedTxId && byId.has(o.matchedTxId)).reverse().slice(0, 3).map((o) => ({ occurrence: o, transaction: byId.get(o.matchedTxId!)! }));
  return { item, amount: recurringAmountView(item, data.transactions), next, recent };
}

/** Rounded average in integer cents (half away from zero), the same rounding as the engine's history estimate. */
export function averageCents(total: Cents, count: number): Cents {
  if (count <= 0) throw new Error('count must be positive');
  const sign = total < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(total) * 2 + count) / (count * 2));
}
