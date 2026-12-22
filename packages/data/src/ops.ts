import type { TableName, WorkspaceData } from '@clarity/shared';

/** Row type for each table. */
export type RowOf = { [K in Exclude<TableName, 'settings'>]: WorkspaceData[K][number] } & { settings: WorkspaceData['settings'] };

export type PutOp = { [K in TableName]: { t: 'put'; table: K; value: RowOf[K] } }[TableName];
export type Op = PutOp | { t: 'del'; table: TableName; id: string };

type Row = { id: string };

function tableArray(data: WorkspaceData, table: TableName): Row[] {
  if (table === 'settings') return [data.settings];
  return data[table] as unknown as Row[];
}

/** Apply ops immutably. */
export function applyOps(data: WorkspaceData, ops: readonly Op[]): WorkspaceData {
  const next: WorkspaceData = { ...data };
  const touched = new Set<TableName>();
  for (const op of ops) {
    if (op.table === 'settings') {
      if (op.t === 'put') next.settings = op.value as WorkspaceData['settings'];
      continue;
    }
    if (!touched.has(op.table)) {
      (next as unknown as Record<string, Row[]>)[op.table] = [...tableArray(data, op.table)];
      touched.add(op.table);
    }
    const arr = (next as unknown as Record<string, Row[]>)[op.table]!;
    const id = op.t === 'put' ? op.value.id : op.id;
    const idx = arr.findIndex((r) => r.id === id);
    if (op.t === 'put') {
      if (idx >= 0) arr[idx] = op.value as Row;
      else arr.push(op.value as Row);
    } else if (idx >= 0) arr.splice(idx, 1);
  }
  return next;
}

/** Phase 12B: one record a change touched, as it was before and after. */
export interface RowChange {
  table: TableName;
  id: string;
  before: Row | undefined;
  after: Row | undefined;
}

const find = (data: WorkspaceData, table: TableName, id: string) => tableArray(data, table).find((r) => r.id === id);

/** The records `ops` touched, once each, in the order they were first touched. */
export function rowChanges(before: WorkspaceData, after: WorkspaceData, ops: readonly Op[]): RowChange[] {
  const seen = new Map<string, RowChange>();
  for (const op of ops) {
    const id = op.t === 'put' ? op.value.id : op.id;
    const key = `${op.table}/${id}`;
    if (!seen.has(key)) seen.set(key, { table: op.table, id, before: find(before, op.table, id), after: find(after, op.table, id) });
  }
  return [...seen.values()];
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Phase 12B: ops that undo `changes` on `now`, the data as it is at that moment. A record nobody touched since goes back
 * exactly as it was. In one that was changed since, only the fields this change set go back and newer values in other
 * fields stay. Null when that is impossible: a field was changed again, or the record was removed or edited in between.
 */
export function undoOps(now: WorkspaceData, changes: readonly RowChange[]): Op[] | null {
  const ops: Op[] = [];
  for (const { table, id, before, after } of [...changes].reverse()) {
    const cur = find(now, table, id);
    if (same(cur, after)) {
      if (before) ops.push({ t: 'put', table, value: before } as PutOp);
      else if (after) ops.push({ t: 'del', table, id });
      continue;
    }
    if (!cur || !before || !after) return null;
    const was = before as unknown as Record<string, unknown>;
    const set = after as unknown as Record<string, unknown>;
    const next: Record<string, unknown> = { ...cur };
    for (const k of new Set([...Object.keys(was), ...Object.keys(set)])) {
      if (k === 'updatedAt' || same(was[k], set[k])) continue;
      // the count of changes since the last backup: take this change's share off, whatever was added or backed up since
      if (table === 'settings' && k === 'txSinceBackup') next[k] = Math.max(0, now.settings.txSinceBackup - ((set[k] as number) - (was[k] as number)));
      else if (!same(next[k], set[k])) return null;
      else if (k in was) next[k] = was[k];
      else delete next[k];
    }
    ops.push({ t: 'put', table, value: next } as unknown as PutOp);
  }
  return ops;
}

/** Ops that revert `ops` when applied to the result of applying them to `before` (nothing else changed in between). */
export function inverseOps(before: WorkspaceData, ops: readonly Op[]): Op[] {
  const after = applyOps(before, ops);
  return undoOps(after, rowChanges(before, after, ops))!;
}

export function emptyWorkspace(settings: WorkspaceData['settings']): WorkspaceData {
  return { accounts: [], transactions: [], recurring: [], exceptions: [], categories: [], settings, importBatches: [], mappingProfiles: [], insightStates: [], stsSnapshots: [], holdings: [], people: [] };
}
