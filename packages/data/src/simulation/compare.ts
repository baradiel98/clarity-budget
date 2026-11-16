import type { DailyLedger, Warning } from '@clarity/engine';
import type { ID } from '@clarity/shared';
import type { DayChange, Outcome, ScenarioDiff, ScenarioMarks } from './types';

/** Changed end-of-day figures between two ledgers, over the dates either one covers (null = outside that window). */
function dayChanges(before: DailyLedger | undefined, after: DailyLedger | undefined): DayChange[] {
  const b = new Map((before?.days ?? []).map((d) => [d.date, d.endCents]));
  const a = new Map((after?.days ?? []).map((d) => [d.date, d.endCents]));
  const dates = [...new Set([...b.keys(), ...a.keys()])].sort();
  const out: DayChange[] = [];
  for (const date of dates) {
    const x = b.has(date) ? b.get(date)! : null;
    const y = a.has(date) ? a.get(date)! : null;
    if (x !== y) out.push({ date, before: x, after: y });
  }
  return out;
}

/** The warning names a record the scenario created, or an occurrence it edited. */
function generated(w: Warning, marks: ScenarioMarks): boolean {
  const ids = [...marks.createdIds.values()].flat();
  if (ids.some((id) => w.id.includes(id))) return true;
  for (const key of marks.editedOccurrences) {
    const [rid, date] = key.split('|');
    if (w.id.includes(`${rid}`) && w.id.includes(`${date}`)) return true;
  }
  return false;
}

/**
 * Phase 5B.1: baseline versus scenario. Every figure is read from the two engine outcomes; the only arithmetic is the
 * difference (after − before) of a figure the engine produced. Warnings are matched by their stable id.
 */
export function compareOutcomes(before: Outcome, after: Outcome, marks: ScenarioMarks): ScenarioDiff {
  const sb = before.safeToSpend, sa = after.safeToSpend;
  const db = before.dashboard, da = after.dashboard;
  const lowNext = (d: Outcome['dashboard']) => (d.lowestBeforeNextIncome ? { cents: d.lowestBeforeNextIncome.cents, date: d.lowestBeforeNextIncome.date, incomeDate: d.lowestBeforeNextIncome.nextIncome.date } : null);
  const wb = new Map(db.warnings.map((w) => [w.id, w]));
  const wa = new Map(da.warnings.map((w) => [w.id, w]));
  const accountIds = [...new Set<ID>([...Object.keys(before.accounts), ...Object.keys(after.accounts)])];
  const accountDays: Record<ID, DayChange[]> = {};
  for (const id of accountIds) { const c = dayChanges(before.accounts[id], after.accounts[id]); if (c.length) accountDays[id] = c; }
  return {
    safeToSpend: {
      cents: { before: sb.cents, after: sa.cents },
      deltaCents: sa.cents - sb.cents,
      shortfallCents: { before: sb.shortfallCents, after: sa.shortfallCents },
      horizonEnd: { before: sb.horizonEnd, after: sa.horizonEnd },
      horizonReason: { before: sb.horizonReason, after: sa.horizonReason },
      lowPoint: { before: { cents: sb.lowPoint.cents, date: sb.lowPoint.date }, after: { cents: sa.lowPoint.cents, date: sa.lowPoint.date } },
    },
    monthEnd: { before: db.monthEnd.cents, after: da.monthEnd.cents, deltaCents: da.monthEnd.cents - db.monthEnd.cents },
    lowestThroughMonthEnd: { before: { cents: db.lowestThroughMonthEnd.cents, date: db.lowestThroughMonthEnd.date }, after: { cents: da.lowestThroughMonthEnd.cents, date: da.lowestThroughMonthEnd.date } },
    lowestBeforeNextIncome: { before: lowNext(db), after: lowNext(da) },
    windowEnd: { before: before.windowEnd, after: after.windowEnd },
    cashDays: dayChanges(before.cash, after.cash),
    accountDays,
    warnings: {
      added: da.warnings.filter((w) => !wb.has(w.id)).map((w) => ({ warning: w, scenarioGenerated: generated(w, marks) })),
      removed: db.warnings.filter((w) => !wa.has(w.id)),
      changed: da.warnings
        .filter((w) => wb.has(w.id) && JSON.stringify(wb.get(w.id)) !== JSON.stringify(w))
        .map((w) => ({ before: wb.get(w.id)!, after: w, scenarioGenerated: generated(w, marks) })),
    },
  };
}
