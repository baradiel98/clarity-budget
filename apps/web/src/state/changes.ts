import { tr } from '@clarity/shared';
import { useCallback } from 'react';
import { useToast } from '../ui/Toast';
import { useRun, useStore } from './session';

/**
 * Phase 12B: for controls that save as soon as they are used and have no place of their own for an error. A change that
 * was not saved (for example because another tab saved first) is always said, never dropped. Forms use `useRun`.
 */
export function useSave(): ReturnType<typeof useRun> {
  const run = useRun();
  const toast = useToast();
  return useCallback(async (fn, opts) => {
    const r = await run(fn, opts);
    if (!r.ok) toast({ message: r.errors.map((e) => e.message).join(' '), tone: 'error' });
    return r;
  }, [run, toast]);
}

/**
 * Phase 12B: `const undoLast = useUndo()`, then `run: undoLast()` for the Undo button of the change just saved. The button
 * belongs to that change: it never undoes another one, and it says so when the change can't be undone any more.
 */
export function useUndo(): () => () => void {
  const { store } = useStore();
  const toast = useToast();
  return useCallback(() => {
    const entry = store.canUndo;
    return () => void (async () => {
      try {
        await store.undo(entry);
      } catch (e) {
        toast({ message: e instanceof Error ? e.message : tr('Something went wrong.', 'Algo salió mal.'), tone: 'error' });
      }
    })();
  }, [store, toast]);
}
