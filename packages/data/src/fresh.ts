/**
 * Rows that were just added or edited get a brief highlight so people can see what changed (web and phone).
 * Purely visual: ids are kept in memory for a few seconds and never stored.
 */
const marked = new Map<string, number>();
const WINDOW_MS = 2500;

export function markFresh(ids: Iterable<string>, now = Date.now()): void {
  for (const id of ids) marked.set(id, now);
  for (const [id, t] of marked) if (now - t > WINDOW_MS) marked.delete(id);
}
/** When the row was marked, while its highlight is still due; otherwise undefined. */
export function freshAt(id: string, now = Date.now()): number | undefined {
  const t = marked.get(id);
  return t !== undefined && now - t <= WINDOW_MS ? t : undefined;
}
export const isFresh = (id: string, now = Date.now()): boolean => freshAt(id, now) !== undefined;
/** The transactions a save adds or changes. */
export const markFreshOps = (ops: readonly { t: string; table?: string; value?: unknown }[]): void =>
  markFresh(ops.flatMap((o) => (o.t === 'put' && o.table === 'transactions' ? [(o.value as { id: string }).id] : [])));
