import { useSyncExternalStore } from 'react';

/**
 * Phase 10L: whether the tab bar is showing. Same rule as the web (apps/web/src/ui/TabBar.tsx): scrolling down more than
 * 6 pt past the top hides it; any scroll up of more than 6 pt, the top (< 40) or the end of the page shows it; a page
 * change shows it. The Add button never hides. Kept outside React so every screen's scroll view can report to it.
 */
export function nextHidden(hidden: boolean, y: number, lastY: number, atEnd: boolean): boolean {
  const d = y - lastY;
  if (y < 40 || d < -6 || atEnd) return false;
  if (d > 6) return true;
  return hidden;
}

/** The tab whose centre is closest to `x` (tab rectangles in the bar's own coordinates). */
export function nearestTab(x: number, tabs: readonly { x: number; w: number }[]): number {
  let best = 0;
  tabs.forEach((t, i) => { if (Math.abs(t.x + t.w / 2 - x) < Math.abs(tabs[best]!.x + tabs[best]!.w / 2 - x)) best = i; });
  return best;
}

let hidden = false;
let lastY = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const tabBar = {
  /** Called by a screen's scroll view with its offset and whether it has reached the end. */
  report(y: number, atEnd: boolean) {
    const next = nextHidden(hidden, y, lastY, atEnd);
    lastY = y;
    if (next !== hidden) { hidden = next; emit(); }
  },
  show() { lastY = 0; if (hidden) { hidden = false; emit(); } },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  get hidden() { return hidden; },
};

export const useTabBarHidden = () => useSyncExternalStore(tabBar.subscribe, () => hidden, () => false);

/** onScroll handler for a ScrollView, FlatList or SectionList. */
export function reportScroll(e: { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number }; contentSize: { height: number } } }) {
  const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
  tabBar.report(contentOffset.y, contentOffset.y + layoutMeasurement.height >= contentSize.height - 4);
}
