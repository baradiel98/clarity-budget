import { applyWeekendRule, expandOccurrences, scheduleDates } from '@clarity/engine';
import { addDays, formatShortDate, relativeDay, tr, type ID, type ISODate, type RecurringItem, type Schedule, type WeekendRule, type WorkspaceData } from '@clarity/shared';

/**
 * Phase 10M: paychecks. Both apps list the next paydays across every income (e.g. "My paycheck" and "Wife's paycheck")
 * and preview a schedule's next dates in the form before saving. Dates come from the engine's own schedule rules
 * (`scheduleDates`, `applyWeekendRule`) and occurrences (`expandOccurrences`: pauses, skips and moves included).
 */
export interface Payday { date: ISODate; recurringId: ID; name: string; cents: number; basis: string; status: string }

/** The next `count` paydays from today on, across every income schedule (skipped and already received ones left out). */
export function nextPaydays(data: WorkspaceData, today: ISODate, count = 6): Payday[] {
  const income = data.recurring.filter((r) => r.kind === 'income');
  const occ = expandOccurrences(income, data.exceptions, data.transactions, { from: today, to: addDays(today, 400), today });
  return occ
    .filter((o) => o.date >= today && o.status !== 'skipped' && o.status !== 'confirmed')
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    .slice(0, count)
    .map((o) => ({ date: o.date, recurringId: o.recurringId, name: o.name, cents: o.amountCents, basis: o.amountBasis, status: o.status }));
}

/** The next `count` dates a schedule gives from `from` on, after its weekend rule and before an optional end date. */
export function previewScheduleDates(schedule: Schedule, weekendRule: WeekendRule, from: ISODate, count = 3, endDate?: ISODate): ISODate[] {
  const raw = scheduleDates(schedule, addDays(from, -3), addDays(from, 800));
  const out: ISODate[] = [];
  for (const d of raw) {
    if (endDate && d > endDate) break;
    const eff = applyWeekendRule(d, weekendRule);
    if (eff >= from && !out.includes(eff)) out.push(eff);
    if (out.length === count) break;
  }
  return out;
}

/** Phase 63: a planned day that is already behind us. Nothing is saved with it: it would never be counted. */
export const DATE_PASSED = () => tr('That date has passed. Choose today or a future date, or record it as a transaction instead.', 'Esa fecha ya pasó. Elige hoy o una fecha futura, o regístralo como movimiento.');

/**
 * Phase 63 (owner): a saved item must never be invisible and uncounted. What is wrong with the days a NEW item would fall
 * on, or null: a one-time item on a day that has passed, or a repeating one that ends before it ever happens. A repeating
 * item whose date has passed is fine: its next one is shown and counted.
 */
export function scheduleProblem(schedule: Schedule, weekendRule: WeekendRule, today: ISODate, endDate?: ISODate): { field: 'date' | 'endDate'; message: string } | null {
  if (schedule.freq === 'once') return schedule.date < today ? { field: 'date', message: DATE_PASSED() } : null;
  if (!endDate || previewScheduleDates(schedule, weekendRule, today, 1, endDate).length) return null;
  if (endDate < today) return { field: 'endDate', message: tr('That end date has passed, so this would never be counted. Choose a later date, or leave it empty.', 'Esa fecha de fin ya pasó, así que esto nunca se contaría. Elige una fecha posterior o déjala vacía.') };
  const next = previewScheduleDates(schedule, weekendRule, today, 1)[0];
  return { field: 'endDate', message: next
    ? tr(`This would end before its next date, ${formatShortDate(next)}. Choose a later date, or leave it empty.`, `Esto terminaría antes de su próxima fecha, ${formatShortDate(next)}. Elige una fecha posterior o déjala vacía.`)
    : tr('This would end before it ever happens. Choose a later date, or leave it empty.', 'Esto terminaría antes de ocurrir. Elige una fecha posterior o déjala vacía.') };
}

/** Whether a repeating item has no day left: its end date came first. */
export const hasEnded = (r: Pick<RecurringItem, 'schedule' | 'weekendRule' | 'endDate'>, today: ISODate): boolean =>
  r.schedule.freq !== 'once' && !!r.endDate && previewScheduleDates(r.schedule, r.weekendRule, today, 1, r.endDate).length === 0;

/**
 * Phase 63: when a scheduled item happens next, for its row in Planning. An item that is not counted (any more) says so
 * here, so nothing in the list is left out of the figures in silence. Null: nothing to say (a paused item has its badge).
 */
export function itemWhen(r: RecurringItem, data: Pick<WorkspaceData, 'exceptions' | 'transactions'>, today: ISODate): { text: string; relative?: string; counted: boolean } | null {
  if (r.paused) return null;
  const next = (d: ISODate) => ({ text: tr(`next ${formatShortDate(d)}`, `próximo: ${formatShortDate(d)}`), relative: relativeDay(d, today), counted: true });
  if (r.schedule.freq === 'once') {
    const day = r.schedule.date;
    const o = expandOccurrences([r], data.exceptions, data.transactions, { from: '1900-01-31', to: '2999-01-01', today })[0];
    if (!o) return { text: tr(`${formatShortDate(day)} has passed: not counted`, `${formatShortDate(day)} ya pasó: no se cuenta`), counted: false };
    if (o.status === 'confirmed') return { text: r.kind === 'income' ? tr('received', 'recibido') : tr('paid', 'pagado'), counted: true };
    if (o.status === 'skipped') return { text: tr(`skipped on ${formatShortDate(o.date)}`, `omitido el ${formatShortDate(o.date)}`), counted: false };
    return o.status === 'overdue' ? { text: tr(`was due ${formatShortDate(o.date)}`, `vencía el ${formatShortDate(o.date)}`), counted: true } : next(o.date);
  }
  const d = previewScheduleDates(r.schedule, r.weekendRule, today, 1, r.endDate)[0];
  if (d) return next(d);
  return r.endDate ? { text: tr(`ended ${formatShortDate(r.endDate)}`, `terminó el ${formatShortDate(r.endDate)}`), counted: false } : null;
}
