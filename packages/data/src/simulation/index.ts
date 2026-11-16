import type { ISODate, WorkspaceData } from '@clarity/shared';
import { applyScenario } from './apply';
import { compareOutcomes } from './compare';
import { evaluate } from './evaluate';
import { validateScenario } from './validate';
import type { Outcome, ScenarioEdit, SimulationResult } from './types';

export * from './types';
export { validateScenario, occurrenceKeyOf } from './validate';
export { applyScenario, disallowedOps, editOps, scenarioIdFactory, SCENARIO_TABLES } from './apply';
export { evaluate } from './evaluate';
export * from './present';
export { compareOutcomes } from './compare';

/**
 * Phase 5B.1: validate → apply to a temporary copy → evaluate both versions with the engine → compare. Pure: reads
 * `data`, returns a result, saves nothing. Pass `baseline` (from `evaluate(data, today)`) to reuse it across scenarios.
 */
export function simulate(
  data: WorkspaceData, today: ISODate, now: number, edits: readonly ScenarioEdit[],
  opts: { baseline?: Outcome; newId?: (prefix: string) => string } = {},
): SimulationResult {
  const issues = validateScenario(data, today, edits);
  if (issues.length) return { ok: false, issues };
  const applied = applyScenario(data, today, now, edits, opts.newId ? { newId: opts.newId } : {});
  if (!applied.ok) return applied;
  const baseline = opts.baseline ?? evaluate(data, today);
  const scenario = evaluate(applied.data, today);
  return { ok: true, baseline, scenario, diff: compareOutcomes(baseline, scenario, applied.marks), marks: applied.marks };
}
