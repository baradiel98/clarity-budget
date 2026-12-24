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

/**
 * Phase 54: every record that is missing what it belongs to, one name each: a return, fee or import line without its
 * payment or import, an owner who is no longer there, a changed date of a scheduled item that was deleted. A return is also
 * missing its payment when that payment no longer covers it (`returnEditProblem` keeps the same rules for edits).
 * A recorded payment may outlive its scheduled item: deleting the item keeps past transactions, and the app says so.
 */
export function looseEnds(d: WorkspaceData): Set<string> {
  const out = new Set<string>();
  const ids = (rows: readonly Row[]) => new Set(rows.map((r) => r.id));
  const accounts = ids(d.accounts), categories = ids(d.categories), people = ids(d.people), recurring = ids(d.recurring);
  const imports = ids(d.importBatches.filter((b) => !b.undoneAt));
  const need = (id: string | null | undefined, there: ReadonlySet<string>, name: string) => { if (id && !there.has(id)) out.add(name); };
  const payments = new Map<string, { accounts: Set<string>; date: string; cents: number; returned: number }>();
  for (const t of d.transactions) {
    if (!t.transferGroupId || t.returnOf) continue;
    const p = payments.get(t.transferGroupId);
    if (p) { p.accounts.add(t.accountId); if (t.date < p.date) p.date = t.date; }
    else payments.set(t.transferGroupId, { accounts: new Set([t.accountId]), date: t.date, cents: Math.abs(t.amountCents), returned: 0 });
  }
  for (const t of d.transactions) {
    need(t.accountId, accounts, `${t.id} account`);
    need(t.categoryId, categories, `${t.id} category`);
    need(t.provenance.importBatchId, imports, `${t.id} import`);
    need(t.statementMatch?.importBatchId, imports, `${t.id} statement`);
    if (t.transferFeeOf && !payments.has(t.transferFeeOf)) out.add(`${t.id} transfer`);
    if (!t.returnOf) continue;
    const p = payments.get(t.returnOf);
    if (!p || !p.accounts.has(t.accountId) || t.date < p.date) out.add(`${t.id} payment`);
    else if (t.amountCents > 0 && (p.returned += t.amountCents) > p.cents) out.add(`${t.returnOf} returned`); // each return has one leg coming in
  }
  for (const r of d.recurring) { need(r.accountId, accounts, `${r.id} account`); need(r.toAccountId, accounts, `${r.id} to`); need(r.categoryId, categories, `${r.id} category`); }
  for (const e of d.exceptions) need(e.recurringId, recurring, `${e.id} item`);
  for (const x of [...d.accounts, ...d.holdings]) need(x.ownerId, people, `${x.id} owner`);
  return out;
}

/**
 * Phase 54: would these ops leave a record without the one it belongs to? What is already so does not count, nor what was
 * so before the change being undone (`known`): a record comes back as it was.
 */
export function leavesLooseEnds(data: WorkspaceData, ops: readonly Op[], known: ReadonlySet<string>): boolean {
  const now = looseEnds(data);
  for (const name of looseEnds(applyOps(data, ops))) if (!now.has(name) && !known.has(name)) return true;
  return false;
}

/** Ops that revert `ops` when applied to the result of applying them to `before` (nothing else changed in between). */
export function inverseOps(before: WorkspaceData, ops: readonly Op[]): Op[] {
  const after = applyOps(before, ops);
  return undoOps(after, rowChanges(before, after, ops))!;
}

export function emptyWorkspace(settings: WorkspaceData['settings']): WorkspaceData {
  return { accounts: [], transactions: [], recurring: [], exceptions: [], categories: [], settings, importBatches: [], mappingProfiles: [], insightStates: [], stsSnapshots: [], holdings: [], people: [] };
}
