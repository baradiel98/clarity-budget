import type { ID, InsightState, ISODate, WorkspaceData } from '@clarity/shared';
import type { Ctx } from './commands';
import type { Op } from './ops';

/**
 * Phase 6F: saved insight dismissals and acknowledgements (table `insightStates`). Pure commands returning ops for the
 * normal store (`store.apply`, with an undo label), like every other change. They never touch transactions, settings
 * (so the backup reminder count doesn't move) or anything the financial engine reads.
 */

/** Period-based state is kept for 13 calendar months including the current one (in Nov 2026: Nov 2025 onward). */
export const INSIGHT_STATE_RETENTION_MONTHS = 13;

/** The first 'YYYY-MM' still kept on `today`. */
export function insightRetentionStart(today: ISODate): string {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7)) - (INSIGHT_STATE_RETENTION_MONTHS - 1);
  while (m < 1) { m += 12; y -= 1; }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

/**
 * Stale: every transaction it referred to is gone (an empty list never counts as gone), or its period is older than the
 * retention window. A finding that simply isn't produced right now is NOT stale: it may come back.
 */
export function isStaleInsightState(s: InsightState, data: Pick<WorkspaceData, 'transactions'>, today: ISODate): boolean {
  if (s.period && s.period < insightRetentionStart(today)) return true;
  if (s.evidenceTxIds.length === 0) return false;
  const ids = new Set(data.transactions.map((t) => t.id));
  return s.evidenceTxIds.every((id) => !ids.has(id));
}

export interface InsightStateInput {
  insightKey: string;
  fingerprint: string;
  evidenceTxIds: readonly ID[];
  period?: string;
}

/** Ops deleting every stale record (the same write as a dismiss or acknowledge; never on their own). */
function pruneOps(ctx: Ctx, keep?: string): Op[] {
  return ctx.data.insightStates.filter((s) => s.insightKey !== keep && isStaleInsightState(s, ctx.data, ctx.today)).map((s) => ({ t: 'del', table: 'insightStates', id: s.id }) as Op);
}

/**
 * Dismiss or acknowledge a finding with its current fingerprint (a changed finding: the new one replaces the old).
 * The row id is random (`ctx.newId('ins')`); an existing record for the same key keeps its id. Stale records go in
 * the same write.
 */
export function setInsightState(ctx: Ctx, input: InsightStateInput, status: InsightState['status']): Op[] {
  const existing = ctx.data.insightStates.find((s) => s.insightKey === input.insightKey);
  const value: InsightState = {
    id: existing?.id ?? ctx.newId('ins'),
    insightKey: input.insightKey,
    status,
    fingerprint: input.fingerprint,
    evidenceTxIds: [...input.evidenceTxIds],
    ...(input.period ? { period: input.period } : {}),
    createdAt: existing?.createdAt ?? ctx.now,
    updatedAt: ctx.now,
  };
  return [{ t: 'put', table: 'insightStates', value }, ...pruneOps(ctx, input.insightKey)];
}

/** Remove the saved state of these findings (e.g. "Show dismissed"). */
export function clearInsightStates(ctx: Ctx, insightKeys: readonly string[]): Op[] {
  const keys = new Set(insightKeys);
  return ctx.data.insightStates.filter((s) => keys.has(s.insightKey)).map((s) => ({ t: 'del', table: 'insightStates', id: s.id }) as Op);
}
