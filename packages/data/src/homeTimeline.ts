import type { Dashboard, UpcomingItem } from '@clarity/engine';
import { diffDays, formatCents, formatShortDate, tr, type Cents, type CurrencyCode, type ISODate } from '@clarity/shared';
import type { BalanceRow } from './homeView';

/**
 * Phase 23 (owner chose direction A, "Timeline"): what Home's timeline, Next up and bank list need, for both apps.
 * Nothing here is a new calculation: every amount is one the engine's dashboard already gives.
 */

export interface TimelineMark {
  id: string;
  date: ISODate;
  /** Where it sits between today (0) and Safe to Spend's last day (100). */
  pct: number;
}

export interface HomeTimeline {
  paydays: TimelineMark[];
  /** Bills and transfers that move cash. */
  bills: TimelineMark[];
  low: { date: ISODate; cents: Cents; pct: number };
  /** The picture in words, for screen readers. */
  summary: string;
}

/** Safe to Spend's period as a line: the dashboard's own cash items and its own low point (as the Phase 10I runway). */
export function buildHomeTimeline(d: Pick<Dashboard, 'upcoming' | 'upcomingLater' | 'safeToSpend'>, today: ISODate, currency: CurrencyCode): HomeTimeline {
  const { horizonEnd: end, lowPoint } = d.safeToSpend;
  const span = Math.max(1, diffDays(end, today));
  const pct = (date: ISODate) => (Math.min(span, Math.max(0, diffDays(date, today))) / span) * 100;
  const inRange = [...d.upcoming, ...d.upcomingLater].filter((u) => u.affectsCash && u.status !== 'skipped' && u.date >= today && u.date <= end);
  const mark = (u: UpcomingItem): TimelineMark => ({ id: u.id, date: u.date, pct: pct(u.date) });
  const paydays = inRange.filter((u) => u.isIncome).map(mark);
  const bills = inRange.filter((u) => !u.isIncome).map(mark);
  const [p, b, low] = [paydays.length, bills.length, formatCents(lowPoint.cents, currency)];
  return {
    paydays,
    bills,
    low: { date: lowPoint.date, cents: lowPoint.cents, pct: pct(lowPoint.date) },
    summary: tr(
      `From today to ${formatShortDate(end)}: ${p} payday${p === 1 ? '' : 's'} and ${b} bill${b === 1 ? '' : 's'} or transfer${b === 1 ? '' : 's'}; lowest ${low} on ${formatShortDate(lowPoint.date)}.`,
      `De hoy al ${formatShortDate(end)}: ${p} ${p === 1 ? 'día de pago' : 'días de pago'} y ${b} ${b === 1 ? 'factura o transferencia' : 'facturas o transferencias'}; mínimo de ${low} el ${formatShortDate(lowPoint.date)}.`,
    ),
  };
}

export interface NextUpRow {
  item: UpcomingItem;
  /**
   * "Leaves you with": the projected cash at the end of the item's day, from the dashboard's own forecast (the one
   * behind the projected month-end balance; estimated income is counted). Given on the last cash item of a day only,
   * so one end-of-day figure never sits beside each of several items. null when the item does not change cash in the
   * forecast: charged to a card, no amount yet, skipped, in another currency, or already covered by an earlier payment.
   */
  leavesCents: Cents | null;
}

export function nextUp(d: Pick<Dashboard, 'forecast'>, items: readonly UpcomingItem[]): NextUpRow[] {
  const counted = (u: UpcomingItem) => u.affectsCash && u.status !== 'unknown' && u.status !== 'skipped' && !u.currency && !u.coveredByEarlierPayment;
  const lastOfDay = new Map<ISODate, string>();
  for (const u of items) if (counted(u)) lastOfDay.set(u.date, u.id);
  const end = new Map(d.forecast.days.map((x) => [x.date, x.endCashCents]));
  return items.map((item) => ({ item, leavesCents: lastOfDay.get(item.date) === item.id ? end.get(item.date) ?? null : null }));
}

/** Credit cards for the bank list: what is owed (negative when in credit), pending included, an archived card that still owes kept. */
export function cardRows(balances: Dashboard['balances']): BalanceRow[] {
  return balances.lines.filter((l) => l.type === 'credit_card').map((l) => ({ accountId: l.accountId, name: l.name, kind: 'card', cents: 0 - l.balanceCents, pendingCents: 0 - l.pendingCents, archived: !!l.archived }));
}

/** How many Next up rows show before "N more this month": phones, and wide screens. */
export const NEXT_UP_PHONE = 3;
export const NEXT_UP_WIDE = 5;

export const HOME_UI = {
  // getters, read in the current language
  get nextUp() { return tr('Next up', 'Lo que sigue'); },
  get leaves() { return tr('Leaves you with', 'Te quedan'); },
  more: (n: number) => tr(`${n} more this month`, `${n} más este mes`),
  get fewer() { return tr('Show fewer', 'Mostrar menos'); },
  /** Follows "$49.41 a day" when Safe to Spend counts on scheduled paychecks: its own qualification, kept. */
  perDayThrough: (end: ISODate) => tr(`through ${formatShortDate(end)}, if your paychecks arrive as scheduled`, `hasta el ${formatShortDate(end)}, si tus sueldos llegan según lo programado`),
  payday: (date: ISODate) => tr(`Payday ${formatShortDate(date)}`, `Día de pago ${formatShortDate(date)}`),
  lowest: (date: ISODate) => tr(`Lowest ${formatShortDate(date)}:`, `Mínimo ${formatShortDate(date)}:`),
  get today() { return tr('Today', 'Hoy'); },
  leftInBudgets: (amount: string) => tr(`${amount} left in budgets`, `${amount} disponibles en presupuestos`),
  overInBudgets: (amount: string) => tr(`${amount} over budget`, `${amount} por encima del presupuesto`),
  ofTotal: (amount: string) => tr(`of ${amount}`, `de ${amount}`),
  get details() { return tr('Balance details', 'Detalles del saldo'); },
  get detailsSub() { return tr('Recorded, month-end and lowest balances', 'Saldo registrado, de fin de mes y más bajo'); },
} as const;
