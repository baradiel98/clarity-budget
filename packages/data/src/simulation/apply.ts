import { tr } from '@clarity/shared';
import type { ID, ISODate, TableName, WorkspaceData } from '@clarity/shared';
import { addTransaction, CommandError, setOccurrenceException, type Ctx } from '../commands';
import { applyOps, type Op } from '../ops';
import { occurrenceKeyOf } from './validate';
import type { ScenarioEdit, ScenarioIssue, ScenarioMarks } from './types';

/** Tables a scenario's commands may touch in the temporary copy (settings: the backup counter a new transaction bumps). */
export const SCENARIO_TABLES: ReadonlySet<TableName> = new Set<TableName>(['transactions', 'exceptions', 'settings']);

/** Ops outside the allowed tables (a command should never produce them for a scenario edit). */
export function disallowedOps(ops: readonly Op[]): Op[] {
  return ops.filter((o) => !SCENARIO_TABLES.has(o.table));
}

/**
 * Temporary ids: `sim_<prefix>_<n>`. No real id has that form (real ids are `<prefix>_<random>`), and every candidate is
 * also checked against every id already in the workspace, so a temporary id can never collide with a real record.
 */
export function scenarioIdFactory(data: WorkspaceData): (prefix: string) => string {
  const taken = new Set<string>();
  for (const t of ['accounts', 'transactions', 'recurring', 'exceptions', 'categories', 'importBatches', 'mappingProfiles'] as const) for (const r of data[t] as { id: string }[]) taken.add(r.id);
  let n = 0;
  return (prefix) => {
    let id: string;
    do id = `sim_${prefix}_${++n}`; while (taken.has(id));
    taken.add(id);
    return id;
  };
}

/** The command input for one edit: exactly what recording that change for real sends (no other route exists). */
export function editOps(ctx: Ctx, e: ScenarioEdit): { ops: Op[]; created: ID[] } {
  switch (e.kind) {
    case 'purchase':
    case 'income': {
      const r = addTransaction(ctx, { kind: e.kind === 'purchase' ? 'expense' : 'income', accountId: e.accountId, date: e.date, amountCents: e.amountCents, merchant: e.label, categoryId: null, status: e.status ?? 'confirmed' });
      return { ops: r.ops, created: r.txs.map((t) => t.id) };
    }
    case 'transfer': {
      const r = addTransaction(ctx, { kind: 'transfer', accountId: e.fromAccountId, toAccountId: e.toAccountId, date: e.date, amountCents: e.amountCents, merchant: e.label, categoryId: null, status: e.status ?? 'confirmed', ...(e.toStatus ? { toStatus: e.toStatus } : {}) });
      return { ops: r.ops, created: r.txs.map((t) => t.id) };
    }
    case 'skip':
      return { ops: setOccurrenceException(ctx, e, 'skip'), created: [] };
    case 'move':
      return { ops: setOccurrenceException(ctx, e, 'move', { newDate: e.newDate }), created: [] };
    case 'setAmount':
      return { ops: setOccurrenceException(ctx, e, 'override', { amountCents: e.amountCents }), created: [] };
  }
}

/**
 * Phase 5B.1: the scenario's temporary workspace. Each edit runs its real command against the copy built so far and the
 * ops are applied with `applyOps`, which copies only the tables it touches and never changes its input: `data` itself
 * is never modified, and nothing here can reach a store, an adapter, a backup or undo history. Removing or reordering
 * edits = calling this again from the real data (nothing is undone step by step). All-or-nothing: any command error
 * rejects the scenario. (An edit to an occurrence that already has a real exception replaces it, in the copy only.)
 */
export function applyScenario(
  data: WorkspaceData, today: ISODate, now: number, edits: readonly ScenarioEdit[], opts: { newId?: (prefix: string) => string } = {},
): { ok: true; data: WorkspaceData; marks: ScenarioMarks } | { ok: false; issues: ScenarioIssue[] } {
  const newId = opts.newId ?? scenarioIdFactory(data);
  let copy = data;
  const createdIds = new Map<string, ID[]>();
  const editedOccurrences = new Set<string>();
  const issues: ScenarioIssue[] = [];
  for (const e of edits) {
    try {
      const { ops, created } = editOps({ data: copy, now, today, newId }, e);
      const bad = disallowedOps(ops);
      if (bad.length) { issues.push({ editId: e.id, field: 'internal', message: tr(`This change would touch ${bad.map((b) => b.table).join(', ')}, which a scenario may not change.`, `Este cambio tocaría ${bad.map((b) => b.table).join(', ')}, que un escenario no puede cambiar.`) }); continue; }
      copy = applyOps(copy, ops);
      createdIds.set(e.id, created);
      if (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount') editedOccurrences.add(occurrenceKeyOf(e.recurringId, e.originalDate));
    } catch (err) {
      if (!(err instanceof CommandError)) throw err;
      for (const i of err.issues) issues.push({ editId: e.id, field: i.field, message: i.message });
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, data: copy, marks: { createdIds, editedOccurrences } };
}
