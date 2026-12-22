import { mergeForm, sameValue, StaleDataError, type Ctx, type Op, FORM_CHANGED } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useData, useRun } from './session';

type Run = ReturnType<typeof useRun>;
type Change = (ctx: Ctx) => Op[] | { ops: Op[] };

/**
 * Phase 13A: keeps a form that edits a saved record in step with that record (rules: packages/data formMerge.ts). When
 * newer data is loaded under the form, untouched fields take it, and a field changed on both sides must be decided
 * before anything is saved. `read` gives the form's values as saved now, or null when the record is gone; a form that
 * adds something new passes null and is left alone. Save with `save`, which also refuses, at its turn in the queue, if
 * the record is no longer the one the form was filled from. The same file is in both apps.
 */
export function useFormSync<V extends object>(read: ((d: WorkspaceData) => V | null) | null, mine: V, set: (patch: Partial<V>) => void) {
  const data = useData();
  const run = useRun();
  const latest = read ? read(data) : null;
  const [base, setBase] = useState(latest);
  const [updated, setUpdated] = useState<(keyof V)[]>([]);
  const [conflicts, setConflicts] = useState<(keyof V)[]>([]);
  const [refused, setRefused] = useState(0);
  const saving = useRef(false); // the form's own change is not news
  const seen = JSON.stringify(latest);
  useEffect(() => {
    if (!latest || !base || saving.current || sameValue(latest, base)) return;
    const m = mergeForm(base, mine, latest);
    set(m.patch);
    setBase(latest);
    const now = Object.keys(m.patch) as (keyof V)[];
    setUpdated((u) => [...new Set([...u, ...now])]);
    setConflicts((c) => [...new Set([...c, ...m.conflicts])].filter((k) => !now.includes(k) && !sameValue(latest[k], mine[k])));
    // only when the saved record changes, or a refused save ends
  }, [seen, refused]);
  const save = async (change: Change, opts?: Parameters<Run>[1]): ReturnType<Run> => {
    if (conflicts.length) return { ok: false, errors: [{ field: 'form', message: FORM_CHANGED.choose }] };
    if (base && !latest) return { ok: false, errors: [{ field: 'form', message: FORM_CHANGED.gone }] };
    saving.current = true;
    const r = await run((ctx) => {
      if (read && base && !sameValue(read(ctx.data), base)) throw new StaleDataError();
      return change(ctx);
    }, opts);
    if (!r.ok) {
      saving.current = false;
      setRefused((n) => n + 1);
    }
    return r;
  };
  const decide = useCallback((k: keyof V, theirs: boolean) => {
    if (theirs && base) set({ [k]: base[k] } as unknown as Partial<V>);
    setConflicts((c) => c.filter((x) => x !== k));
  }, [base, set]);
  return { save, decide, updated, conflicts, base, mine };
}
