import { tr } from '@clarity/shared';
import { addDays, formatCents, formatShortDate, type Account, type ISODate, type Transaction, type WorkspaceData } from '@clarity/shared';
import { buildDashboard, computeSafeToSpend, OVERDUE_LOOKBACK_DAYS, type Dashboard, type SafeToSpend } from '@clarity/engine';
import type { ExplanationView } from './dayDetails';
import { engineInput } from './selectors';

/**
 * Everything the Home screen shows, derived once for both apps (web and mobile). Every amount comes from the
 * engine's `Dashboard`; this only adds presentation facts (which figures repeat, which transactions are recent),
 * so the two apps cannot drift apart. No money is calculated here beyond summing engine events for display.
 */
export interface HomeView {
  dashboard: Dashboard;
  /** Projected month-end minus available cash now. */
  monthEndDeltaCents: number;
  /** Safe to Spend breakdown: income counted before the low point, and bills/transfers through it (signed). */
  stsIncomeBeforeCents: number;
  stsBillsBeforeCents: number;
  /** "Lowest before next income" is the very same point as "Lowest balance" (say so instead of repeating it). */
  sameLow: boolean;
  /** Nothing is scheduled today, so the end-of-today figure equals available cash. */
  quietToday: boolean;
  /** Most recent recorded transactions (transfers once, from the sending side), newest first. */
  recent: Transaction[];
  /**
   * Phase 4B.2: which supporting figures Home shows (both apps). A figure is hidden only when it is the very same
   * amount on the very same date as one already shown more prominently (the recorded balance, or another low point):
   * - stsLow: Safe to Spend's lowest point (through its horizon), unless it is today's recorded balance or the very
   *   amount Safe to Spend shows (no reserve: Safe to Spend IS the low, and its caption gives the date);
   * - monthLow: the lowest balance this month, unless it is that same point (or today's recorded balance);
   * - lowBeforeIncome: the lowest before next income, unless it is one of those points (false when there is none);
   * - endOfDay: the end-of-today figure, unless nothing else is scheduled today (`quietToday`: it equals the balance) or
 *   it is today's low point already shown (same amount, today).
   */
  show: { stsLow: boolean; monthLow: boolean; lowBeforeIncome: boolean; endOfDay: boolean };
  /**
   * Phase 4B.2: Safe to Spend's "Why this number?": the engine's explanation, with the card's former "after the low
   * point" sentence added to its summary (the card no longer shows it). Lines, amounts and assumptions unchanged.
   */
  stsExplanation: ExplanationView;
}

/** Phase 11B (Budget First spec): Home shows the 3 most recent transactions, then All. */
export const RECENT_COUNT = 3;

/** The most recent recorded transactions, newest first; a transfer once, from its sending side. */
export function recentTransactions(data: WorkspaceData, today: ISODate, count: number): Transaction[] {
  return data.transactions
    .filter((t) => t.date <= today && (t.kind !== 'transfer' || t.amountCents < 0))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    .slice(0, count);
}

/** Phase 63 went live on this day. A bill moved later was never left out for the person who moved it. */
const MOVES_COUNTED_SINCE = Date.UTC(2026, 11, 27);

/**
 * Phase 64 (owner): "a correct figure that changes silently reads as a bug". Until Phase 63 an item moved to a day inside
 * the period was left out when its usual day was more than a week outside what the period looks at. For someone who had
 * moved one, this says by how much the figure changed and because of what. The figure from before is worked out by the
 * same calculation with those items left out. Null for everyone else, and once the moved item has passed or is recorded.
 */
export function movedItemsNotice(data: WorkspaceData, today: ISODate, now: SafeToSpend): string | null {
  const first = addDays(today, -OVERDUE_LOOKBACK_DAYS - 7), last = addDays(now.horizonEnd, 7);
  const late = data.exceptions.filter((e) => e.action === 'move' && e.newDate && e.newDate <= now.horizonEnd && e.updatedAt < MOVES_COUNTED_SINCE && (e.originalDate < first || e.originalDate > last));
  if (!late.length) return null;
  const ids = new Set(late.map((e) => e.id));
  const without = (skip: (id: string) => boolean) => computeSafeToSpend(engineInput({ ...data, exceptions: data.exceptions.map((e) => (skip(e.id) ? { ...e, action: 'skip' as const } : e)) }, today)).cents;
  const difference = now.cents - without((id) => ids.has(id));
  if (difference === 0) return null;
  const names = late.filter((e) => without((id) => id === e.id) !== now.cents).map((e) => tr(`${data.recurring.find((r) => r.id === e.recurringId)?.name} (moved from ${formatShortDate(e.originalDate)} to ${formatShortDate(e.newDate!)})`, `${data.recurring.find((r) => r.id === e.recurringId)?.name} (movido del ${formatShortDate(e.originalDate)} al ${formatShortDate(e.newDate!)})`));
  const amount = formatCents(Math.abs(difference), data.settings.baseCurrency);
  const list = names.length > 1 ? tr(`${names.slice(0, -1).join(', ')} and ${names.at(-1)}`, `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`) : names[0] ?? '';
  const counted = names.length > 1 ? tr('they are counted now', 'ahora se cuentan') : tr('it is counted now', 'ahora se cuenta');
  return difference < 0
    ? tr(`This is ${amount} lower than earlier versions of Clarity showed. They left out ${list} by mistake; ${counted}.`, `Es ${amount} menos de lo que mostraban las versiones anteriores de Clarity. Omitían por error ${list}; ${counted}.`)
    : tr(`This is ${amount} higher than earlier versions of Clarity showed. They left out ${list} by mistake; ${counted}.`, `Es ${amount} más de lo que mostraban las versiones anteriores de Clarity. Omitían por error ${list}; ${counted}.`);
}

export function buildHomeView(data: WorkspaceData, today: ISODate): HomeView {
  const d = buildDashboard(engineInput(data, today));
  const s = d.safeToSpend;
  const notice = movedItemsNotice(data, today, s);
  const lb = d.lowestBeforeNextIncome;
  const cash = d.balances.availableCashCents;
  const same = (a: { date: ISODate; cents: number }, b: { date: ISODate; cents: number }) => a.date === b.date && a.cents === b.cents;
  const isBalanceToday = (p: { date: ISODate; cents: number }) => same(p, { date: today, cents: cash });
  const month = d.lowestThroughMonthEnd;
  const quietToday = (d.forecast.days.find((x) => x.date === today)?.events.length ?? 0) === 0 && !d.upcoming.some((u) => u.status === 'overdue' && !u.isIncome);
  return {
    dashboard: d,
    monthEndDeltaCents: d.monthEnd.cents - d.balances.availableCashCents,
    stsIncomeBeforeCents: s.lowPoint.incomeBefore.reduce((a, e) => a + e.cashDeltaCents, 0),
    stsBillsBeforeCents: s.lowPoint.obligations.reduce((a, e) => a + e.cashDeltaCents, 0),
    sameLow: !!lb && lb.date === d.lowestThroughMonthEnd.date && lb.cents === d.lowestThroughMonthEnd.cents,
    quietToday,
    recent: recentTransactions(data, today, RECENT_COUNT),
    show: {
      stsLow: !isBalanceToday(s.lowPoint) && s.lowPoint.cents !== s.cents,
      monthLow: !same(month, s.lowPoint) && !isBalanceToday(month),
      lowBeforeIncome: !!lb && !same(lb, month) && !same(lb, s.lowPoint) && !isBalanceToday(lb),
      endOfDay: !quietToday && !same({ date: today, cents: d.endOfDay.cents }, s.lowPoint) && !same({ date: today, cents: d.endOfDay.cents }, month),
    },
    stsExplanation: { ...s.explanation, ...(s.afterLow.note ? { summary: `${s.explanation.summary} ${s.afterLow.note}` } : {}), ...(notice ? { notice } : {}) },
  };
}

/** How a recent transaction is titled and signed on Home (both apps). */
export function recentRow(t: Transaction, categoryName: string | undefined): { title: string; meta: string; cents: number; sign: 'always' | 'never'; inflow: boolean } {
  const transfer = t.kind === 'transfer';
  return {
    title: transfer ? tr('Transfer', 'Transferencia') : t.merchant || (t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción')),
    meta: transfer ? tr('Between accounts', 'Entre cuentas') : categoryName ?? tr('Uncategorized', 'Sin categoría'),
    cents: transfer ? Math.abs(t.amountCents) : t.amountCents,
    sign: transfer ? 'never' : 'always',
    inflow: t.amountCents > 0 && !transfer,
  };
}

/**
 * Phase 9P (audit L1): the currency a recent transaction's amount is shown in on Home (both apps): its own account's
 * currency, the same rule as the Transactions screens. Never converted. A transaction whose account record is missing
 * falls back to the base currency (as Transactions does); archived accounts keep their record and currency. A transfer
 * is listed once, from the sending account, so it is shown in the sending account's currency.
 */
export function recentRowCurrency(t: Pick<Transaction, 'accountId'>, accounts: readonly Pick<Account, 'id' | 'currency'>[], baseCurrency: string): string {
  return accounts.find((a) => a.id === t.accountId)?.currency ?? baseCurrency;
}

/** How many items of `Dashboard.upcomingLater` Home lists before "N more through <date>" (both apps). */
export const UPCOMING_LATER_PREVIEW = 4;

/** The later items Home shows, and how many more are counted in Safe to Spend through the horizon. */
export function upcomingLaterPreview(d: Dashboard): { shown: Dashboard['upcomingLater']; more: number; until: string } {
  return { shown: d.upcomingLater.slice(0, UPCOMING_LATER_PREVIEW), more: Math.max(0, d.upcomingLater.length - UPCOMING_LATER_PREVIEW), until: d.upcomingLaterUntil };
}

/**
 * Money going out that Safe to Spend counts (Upcoming + Later), for the first overview after onboarding,
 * so a bill entered during setup is visibly accounted for (Phase 4A). First `limit` items + how many more.
 */
export function countedOutflows(d: Dashboard, limit = 4): { items: Dashboard['upcoming']; more: number; until: string } {
  const all = [...d.upcoming, ...d.upcomingLater].filter((u) => u.cents < 0 && u.affectsCash);
  return { items: all.slice(0, limit), more: Math.max(0, all.length - limit), until: d.upcomingLaterUntil };
}

/**
 * Phase 4B.4: past-due scheduled items, for the catch-up review (Planning) and the one-line summary on Home (both
 * apps). Nothing is decided here: these are exactly the engine's Upcoming items with status "overdue" (a bill with no
 * payment recorded, counted as still owed today; income not recorded yet, not counted), grouped by scheduled item,
 * oldest first. No item is assumed paid or unpaid; each is resolved only by the user's own Mark paid / Record (which
 * can link an existing payment) or Skip, one occurrence at a time.
 */
export interface CatchUpGroup {
  recurringId: string;
  name: string;
  isIncome: boolean;
  items: Dashboard['upcoming'];
}
export interface CatchUp {
  /** Past-due occurrences still needing a decision. */
  count: number;
  bills: number;
  income: number;
  oldest: ISODate | null;
  groups: CatchUpGroup[];
}
export function catchUp(d: Dashboard): CatchUp {
  const items = d.upcoming.filter((u) => u.status === 'overdue' && u.occurrence).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.label.localeCompare(b.label)));
  const groups = new Map<string, CatchUpGroup>();
  for (const u of items) {
    const id = u.occurrence!.recurringId;
    const g = groups.get(id) ?? { recurringId: id, name: u.label, isIncome: u.isIncome, items: [] };
    g.items.push(u);
    groups.set(id, g);
  }
  return { count: items.length, bills: items.filter((u) => !u.isIncome).length, income: items.filter((u) => u.isIncome).length, oldest: items[0]?.date ?? null, groups: [...groups.values()] };
}

/** Phase 4B.4: Home's Upcoming list without the past-due items (they are summarized in one line and reviewed in Planning). */
export const currentUpcoming = (d: Dashboard): Dashboard['upcoming'] => d.upcoming.filter((u) => u.status !== 'overdue');

/**
 * Phase 4B.4: the warning list without the per-item "is overdue" / "not recorded" warnings, which the catch-up review
 * lists itself (every one, with its actions). Every other warning is kept, in order.
 */
export const warningsBesideCatchUp = (warnings: Dashboard['warnings']): Dashboard['warnings'] => warnings.filter((w) => !w.id.startsWith('overdue:'));

/**
 * Phase 8F: the accounts behind Home's recorded balance, for the balance card (web desktop and tablet). Only the
 * engine's own balance lines, unchanged: spendable accounts (they add up to the recorded balance) and credit cards
 * (they add up to "card owed"; an archived card that still owes money is kept, as in the total). Accounts in another
 * currency and assets that don't count as spendable are not in either total, so they aren't listed. Shown only when
 * there are at least two rows (one row would repeat the figure above it). At most `max` rows; `more` counts the rest.
 */
export interface BalanceRow {
  accountId: string;
  name: string;
  kind: 'cash' | 'card';
  /** cash: the recorded balance; card: what is owed (negative when the card is in credit). */
  cents: number;
  /** Pending activity already included in `cents` (the engine's own figure for the account; 0 when none). */
  pendingCents: number;
  archived: boolean;
}
export const BALANCE_ROWS_MAX = 5;
export function balanceRows(balances: Dashboard['balances'], max = BALANCE_ROWS_MAX): { rows: BalanceRow[]; more: number } {
  const all: BalanceRow[] = [
    ...balances.lines.filter((l) => l.countsAsCash).map((l) => ({ accountId: l.accountId, name: l.name, kind: 'cash' as const, cents: l.balanceCents, pendingCents: l.pendingCents, archived: false })),
    ...balances.lines.filter((l) => l.type === 'credit_card').map((l) => ({ accountId: l.accountId, name: l.name, kind: 'card' as const, cents: 0 - l.balanceCents, pendingCents: 0 - l.pendingCents, archived: !!l.archived })),
  ];
  if (all.length < 2) return { rows: [], more: 0 };
  return { rows: all.slice(0, max), more: Math.max(0, all.length - max) };
}
