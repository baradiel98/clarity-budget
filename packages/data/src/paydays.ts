import { applyWeekendRule, expandOccurrences, scheduleDates } from '@clarity/engine';
import { addDays, type ID, type ISODate, type Schedule, type WeekendRule, type WorkspaceData } from '@clarity/shared';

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
