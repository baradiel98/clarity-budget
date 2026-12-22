import { budgetSummary, currencyAccountIds, spendingByCategory } from '@clarity/engine';
import type { Dashboard } from '@clarity/engine';
import { addDays, addMonths, daysInMonth, diffDays, formatCents, getLocale, minISO, monthNameLong, parseISO, toISO, type Cents, type ISODate, type Transaction, type WorkspaceData } from '@clarity/shared';

/**
 * Phase 12A (owner-approved): the new figures of the combined design. Every one is derived from recorded data with the
 * existing definitions; nothing is estimated or collected.
 */

/**
 * Safe to Spend spread evenly over the days it covers (today through its horizon, both included), rounded DOWN to the
 * cent so it never overstates. null when Safe to Spend is not positive (a shortfall has no "a day").
 */
export function safeToSpendPerDay(sts: Dashboard['safeToSpend'], today: ISODate): { cents: Cents; days: number } | null {
  const days = diffDays(sts.horizonEnd, today) + 1;
  if (sts.cents <= 0 || days < 1) return null;
  return { cents: Math.floor(sts.cents / days), days };
}

export interface BudgetPace {
  month: string;
  daysInMonth: number;
  /** Today's day of the month. */
  day: number;
  budgetedCents: Cents;
  /** Budgeted spending (purchases minus refunds in budgeted categories, as Budget) added up through each day 1..day. */
  thisMonth: Cents[];
  /** The same for last month, every day of it, against today's budgets. */
  lastMonth: Cents[];
  lastMonthLabel: { y: number; m: number };
  spentCents: Cents;
  /** An even pace through the budget by today: budgeted × day / days in the month, rounded to the cent. */
  evenPaceCents: Cents;
  /** evenPace − spent: positive = under, negative = over. */
  underCents: Cents;
  /** Last month by the same day of the month (its last day when shorter). */
  lastMonthSameDayCents: Cents;
}

/** Null when no category has a budget. Base-currency accounts only (as Budget). */
export function budgetPace(data: WorkspaceData, today: ISODate): BudgetPace | null {
  const { y, m, d } = parseISO(today);
  const ids = currencyAccountIds(data.accounts, data.settings.baseCurrency);
  const from = toISO(y, m, 1);
  const first = budgetSummary(data.categories, data.transactions, from, from, ids);
  if (!data.categories.some((c) => c.kind === 'expense' && c.budgetCents != null)) return null;
  const upTo = (start: ISODate, day: number) => budgetSummary(data.categories, data.transactions, start, addDays(start, day - 1), ids).spentBudgetedCents;
  const thisMonth = Array.from({ length: d }, (_, i) => upTo(from, i + 1));
  const last = addMonths(y, m, -1);
  const lastFrom = toISO(last.y, last.m, 1);
  const lastDays = daysInMonth(last.y, last.m);
  const lastMonth = Array.from({ length: lastDays }, (_, i) => upTo(lastFrom, i + 1));
  const dim = daysInMonth(y, m);
  const budgeted = first.budgetedCents;
  const spent = thisMonth[d - 1] ?? 0;
  const evenPace = Math.round((budgeted * d) / dim);
  return {
    month: from.slice(0, 7), daysInMonth: dim, day: d, budgetedCents: budgeted, thisMonth, lastMonth, lastMonthLabel: last,
    spentCents: spent, evenPaceCents: evenPace, underCents: evenPace - spent,
    lastMonthSameDayCents: lastMonth[Math.min(d, lastDays) - 1] ?? 0,
  };
}

export interface WeekBucket { from: ISODate; to: ISODate; /** null: the week has not started yet. */ cents: Cents | null; lastMonthCents: Cents }
export interface WeeklySpending {
  month: string;
  weeks: WeekBucket[];
  /** This month through today, and last month through the same day of the month. */
  soFarCents: Cents;
  lastMonthSameDayCents: Cents;
  lastMonthLabel: { y: number; m: number };
}

/**
 * Spending (purchases minus refunds, every category, base currency; the Reports definition) by week of the month:
 * days 1–7, 8–14, 15–21, 22–28, 29–end. This month counts only through today; last month's same weeks are whole.
 */
export function weeklySpending(data: WorkspaceData, today: ISODate): WeeklySpending {
  const { y, m, d } = parseISO(today);
  const ids = currencyAccountIds(data.accounts, data.settings.baseCurrency);
  const sum = (from: ISODate, to: ISODate) => { let s = 0; for (const v of spendingByCategory(data.transactions, from, to, ids).values()) s += v; return s; };
  const last = addMonths(y, m, -1);
  const dim = daysInMonth(y, m);
  const lastDim = daysInMonth(last.y, last.m);
  const starts = [1, 8, 15, 22, 29];
  const weeks: WeekBucket[] = starts.filter((s) => s <= dim).map((s, i) => {
    const endDay = i === starts.length - 1 ? dim : Math.min(s + 6, dim);
    const from = toISO(y, m, s);
    const to = toISO(y, m, endDay);
    const lastTo = i === starts.length - 1 ? lastDim : Math.min(s + 6, lastDim);
    const lastMonthCents = s <= lastDim ? sum(toISO(last.y, last.m, s), toISO(last.y, last.m, lastTo)) : 0;
    return { from, to, cents: s > d ? null : sum(from, minISO(to, today)), lastMonthCents };
  });
  return {
    month: today.slice(0, 7), weeks,
    soFarCents: sum(toISO(y, m, 1), today),
    lastMonthSameDayCents: sum(toISO(last.y, last.m, 1), toISO(last.y, last.m, Math.min(d, lastDim))),
    lastMonthLabel: last,
  };
}

export interface MerchantMonth { month: string; totalCents: Cents; rows: Transaction[] }
export interface MerchantHistory { merchant: string; currency: string; months: MerchantMonth[]; /** Same merchant in accounts of another currency: not added in. */ otherCurrencyCount: number }

/**
 * Every recorded transaction (dated today or earlier, transfers excluded) with the same merchant as `txId`
 * (ignoring case and spaces at the ends), in accounts of the same currency, by month, newest first. Totals add the
 * signed amounts as recorded (a refund lowers its month). null when the transaction has no merchant.
 */
export function merchantHistory(data: WorkspaceData, txId: string, today: ISODate): MerchantHistory | null {
  const tx = data.transactions.find((t) => t.id === txId);
  const key = tx?.merchant?.trim().toLowerCase();
  if (!tx || !key) return null;
  const currencyOf = (id: string) => data.accounts.find((a) => a.id === id)?.currency ?? data.settings.baseCurrency;
  const currency = currencyOf(tx.accountId);
  const same = data.transactions.filter((t) => t.kind !== 'transfer' && t.date <= today && t.merchant?.trim().toLowerCase() === key);
  const inCur = same.filter((t) => currencyOf(t.accountId) === currency);
  const byMonth = new Map<string, Transaction[]>();
  for (const t of inCur) byMonth.set(t.date.slice(0, 7), [...(byMonth.get(t.date.slice(0, 7)) ?? []), t]);
  const months = [...byMonth].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([month, rows]) => ({
    month,
    totalCents: rows.reduce((s, t) => s + t.amountCents, 0),
    rows: rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt)),
  }));
  return { merchant: tx.merchant!.trim(), currency, months, otherCurrencyCount: same.length - inCur.length };
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/**
 * Phase 12C: the pace chart's words (both apps). `flag` sits at today's point ("$176.75 under"); `line` says it in a
 * sentence with last month by the same day. The comparison is left out when last month has nothing recorded.
 */
export function paceWords(p: BudgetPace, currency: string): { flag: string; under: boolean; line: string } {
  const f = (c: number) => formatCents(Math.abs(c), currency);
  const lastName = monthNameLong(p.lastMonthLabel.m);
  const dayN = Math.min(p.day, p.lastMonth.length);
  const diff = p.spentCents - p.lastMonthSameDayCents;
  const hasLast = (p.lastMonth[p.lastMonth.length - 1] ?? 0) !== 0;
  if (getLocale() === 'es') {
    // Phase 20: "al día 15" in place of the English ordinal
    const flag = p.underCents > 0 ? `${f(p.underCents)} menos` : p.underCents < 0 ? `${f(p.underCents)} más` : 'Al ritmo'; // short: the flag is narrow
    const first = p.underCents > 0 ? `${f(p.underCents)} por debajo de un ritmo parejo.` : p.underCents < 0 ? `${f(p.underCents)} por encima de un ritmo parejo.` : 'Justo a un ritmo parejo.';
    const by = `al día ${dayN}`;
    const second = !hasLast ? '' : diff < 0 ? ` ${f(diff)} menos que en ${lastName} ${by}.` : diff > 0 ? ` ${f(diff)} más que en ${lastName} ${by}.` : ` Lo mismo que en ${lastName} ${by}.`;
    return { flag, under: p.underCents >= 0, line: first + second };
  }
  const flag = p.underCents > 0 ? `${f(p.underCents)} under` : p.underCents < 0 ? `${f(p.underCents)} over` : 'On pace';
  const first = p.underCents > 0 ? `${f(p.underCents)} under an even pace.` : p.underCents < 0 ? `${f(p.underCents)} over an even pace.` : 'Right on an even pace.';
  const by = `by the ${ordinal(dayN)}`;
  const second = !hasLast ? '' : diff < 0 ? ` ${f(diff)} less than ${lastName} ${by}.` : diff > 0 ? ` ${f(diff)} more than ${lastName} ${by}.` : ` The same as ${lastName} ${by}.`;
  return { flag, under: p.underCents >= 0, line: first + second };
}

/**
 * Phase 12D: Reports' comparison line for spending by week: this month so far against last month by the same day.
 * Left out (null) when last month has nothing recorded.
 */
export function weeklyWords(w: WeeklySpending, currency: string): string | null {
  const lastTotal = w.weeks.reduce((s, x) => s + x.lastMonthCents, 0);
  if (lastTotal === 0) return null;
  const f = (c: number) => formatCents(c, currency); // totals keep their sign: more refunds than purchases is below zero
  const by = formatCents(Math.abs(w.soFarCents - w.lastMonthSameDayCents), currency);
  const name = monthNameLong(w.lastMonthLabel.m);
  const diff = w.soFarCents - w.lastMonthSameDayCents;
  if (getLocale() === 'es') {
    const vsEs = `(${f(w.soFarCents)} contra ${f(w.lastMonthSameDayCents)})`;
    return diff > 0 ? `${by} más que en ${name} al mismo día ${vsEs}.` : diff < 0 ? `${by} menos que en ${name} al mismo día ${vsEs}.` : `Lo mismo que en ${name} al mismo día (${f(w.soFarCents)}).`;
  }
  const vs = `(${f(w.soFarCents)} against ${f(w.lastMonthSameDayCents)})`;
  return diff > 0 ? `${by} more than ${name} by the same day ${vs}.` : diff < 0 ? `${by} less than ${name} by the same day ${vs}.` : `The same as ${name} by the same day (${f(w.soFarCents)}).`;
}
