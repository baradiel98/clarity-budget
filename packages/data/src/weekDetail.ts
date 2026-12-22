import { currencyAccountIds, spendingByCategory } from '@clarity/engine';
import { addMonths, daysInMonth, formatCents, formatShortDate, minISO, parseISO, toISO, tr, type Cents, type ISODate, type Transaction, type WorkspaceData } from '@clarity/shared';
import type { WeekBucket } from './paceView';

/** Phase 31: what makes up one week of `weeklySpending`, by the same definition, so the parts always add up to the bar. */
export interface WeekDetail {
  from: ISODate;
  /** The week's end, or today while it is running. */
  to: ISODate;
  totalCents: Cents;
  /** Largest first; at most `CATS`, then `restCents` for the other `restCount`. A category can be below zero when more came back than was spent. */
  categories: { id: string | null; name: string; icon: string | undefined; cents: Cents }[];
  restCount: number;
  restCents: Cents;
  /** The largest single purchases. */
  purchases: Transaction[];
  /** Every transaction counted (purchases and refunds). */
  count: number;
  refundsCents: Cents;
  /** The same days of last month; null when last month doesn't have them. */
  before: { from: ISODate; to: ISODate; cents: Cents } | null;
}
const CATS = 4;
const PURCHASES = 3;

export function weekDetail(data: WorkspaceData, today: ISODate, w: Pick<WeekBucket, 'from' | 'to'>): WeekDetail {
  const ids = currencyAccountIds(data.accounts, data.settings.baseCurrency);
  const to = minISO(w.to, today);
  const names = new Map(data.categories.map((c) => [c.id, c]));
  const all = [...spendingByCategory(data.transactions, w.from, to, ids)].filter(([, c]) => c !== 0).map(([id, cents]) => {
    const c = id ? names.get(id) : undefined;
    return { id, name: id ? c?.name ?? tr('Unknown category', 'Categoría desconocida') : tr('Uncategorized', 'Sin categoría'), icon: c?.icon, cents };
  }).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const keep = all.length === CATS + 1 ? CATS + 1 : CATS; // never "1 more category": the row itself fits there
  const rest = all.slice(keep);
  const counted = data.transactions.filter((t) => (t.kind === 'expense' || t.kind === 'refund') && t.date >= w.from && t.date <= to && ids.has(t.accountId));
  const s = parseISO(w.from), e = parseISO(to);
  const last = addMonths(s.y, s.m, -1);
  const lastDim = daysInMonth(last.y, last.m);
  const whole = to === w.to;
  const lastTo = whole && s.d === 29 ? lastDim : Math.min(e.d, lastDim); // days 29–end are compared with 29–end, as the grey bar
  const bFrom = toISO(last.y, last.m, Math.min(s.d, lastDim)), bTo = toISO(last.y, last.m, lastTo);
  const sum = (m: ReadonlyMap<string | null, Cents>) => { let n = 0; for (const v of m.values()) n += v; return n; };
  return {
    from: w.from, to, totalCents: all.reduce((n, c) => n + c.cents, 0),
    categories: all.slice(0, keep), restCount: rest.length, restCents: rest.reduce((n, c) => n + c.cents, 0),
    purchases: counted.filter((t) => t.kind === 'expense').sort((a, b) => a.amountCents - b.amountCents || (a.date < b.date ? 1 : -1)).slice(0, PURCHASES),
    count: counted.length,
    refundsCents: counted.filter((t) => t.kind === 'refund').reduce((n, t) => n + t.amountCents, 0),
    before: s.d <= lastDim ? { from: bFrom, to: bTo, cents: sum(spendingByCategory(data.transactions, bFrom, bTo, ids)) } : null,
  };
}

/** "Nov 1–7": the days, the month once; one day is just that day. */
export const weekDays = (from: ISODate, to: ISODate) => (from === to ? formatShortDate(from) : tr(`${formatShortDate(from)}–${Number(to.slice(8))}`, `${Number(from.slice(8))}–${formatShortDate(to)}`));

export const WEEK_UI = {
  /** "$25.02 more than Oct 8–13": always names the days it compares with. */
  against: (d: WeekDetail, currency: string) => {
    if (!d.before) return '';
    const diff = d.totalCents - d.before.cents;
    const days = weekDays(d.before.from, d.before.to);
    const amount = formatCents(Math.abs(diff), currency);
    const es = d.before.from === d.before.to ? `el ${days}` : `en los días ${days}`;
    if (diff === 0) return tr(`The same as ${days}`, `Igual que ${es}`);
    return diff > 0 ? tr(`${amount} more than ${days}`, `${amount} más que ${es}`) : tr(`${amount} less than ${days}`, `${amount} menos que ${es}`);
  },
  rest: (n: number) => tr(`${n} more categories`, `${n} categorías más`),
  get largest() { return tr('Largest purchases', 'Compras más grandes'); },
  refunds: (amount: string) => tr(`${amount} in refunds is already taken off.`, `Ya se restaron ${amount} de reembolsos.`),
  get see() { return tr('See this week in Transactions', 'Ver esta semana en Movimientos'); },
};
