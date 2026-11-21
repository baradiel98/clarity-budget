import { useEffect } from 'react';
import { dailySnapshotOps } from '@clarity/data';
import { useSession, useStore } from './session';

/**
 * Phase 8E: Safe to Spend is saved once a day, from saved data, the first time the unlocked app opens that day (and
 * again when the date changes while it is open), so Ask can later explain what changed. Never in sample data. A save
 * that fails (for example a write from another place in between) is skipped; the next open saves the day's figure.
 */
export function DailySnapshot() {
  const { store, demo } = useStore();
  const { today } = useSession();
  useEffect(() => {
    if (demo || store.isLocked) return;
    const ops = dailySnapshotOps(store.ctx(Date.now(), today));
    if (ops.length) store.apply(ops).catch(() => undefined);
  }, [store, demo, today]);
  return null;
}
