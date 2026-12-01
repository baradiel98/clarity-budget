import { useSyncExternalStore } from 'react';

/**
 * Phase 10L fix: whether the sample data is open, and how to leave it, for the page banner (pages render it; the tab
 * layout, which knows the session, sets it). Kept outside React so any page can read it without the session provider.
 */
let state: { on: boolean; exit: (() => void) | null } = { on: false, exit: null };
const listeners = new Set<() => void>();
export const demoBanner = {
  set(on: boolean, exit: (() => void) | null) { if (state.on !== on || state.exit !== exit) { state = { on, exit }; listeners.forEach((l) => l()); } },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useDemoBanner = () => useSyncExternalStore(demoBanner.subscribe, () => state, () => state);
