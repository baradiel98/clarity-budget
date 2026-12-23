/**
 * Phase 33: the bottom bar's slider while a finger moves it, the same in both apps. It is centred under the finger and its
 * width goes over from one tab's to the next as it passes between them, so it never jumps where two tabs meet.
 */
export interface TabSlot { x: number; w: number }

/** Where the slider is for a finger at `at`: inside the tabs' row, never past its ends. `x` is its left side. */
export function lensAt(at: number, tabs: readonly TabSlot[], min = 0): TabSlot {
  const first = tabs[0], last = tabs[tabs.length - 1];
  if (!first || !last) return { x: at - min / 2, w: min };
  const mid = (t: TabSlot) => t.x + t.w / 2;
  const next = tabs.findIndex((t) => mid(t) >= at);
  let w: number;
  if (next === 0) w = first.w;
  else if (next === -1) w = last.w;
  else {
    const a = tabs[next - 1]!, b = tabs[next]!;
    w = a.w + (b.w - a.w) * ((at - mid(a)) / (mid(b) - mid(a) || 1));
  }
  w = Math.max(min, w);
  return { x: Math.max(first.x, Math.min(at - w / 2, last.x + last.w - w)), w };
}

/** How long the slider takes to reach a finger that came down away from it. */
export const LENS_CATCH_UP = 260;
/** The part of that first distance still left after `ms`: it eases to nothing, and from then on the slider is under the finger. */
export function lensCatchUp(ms: number): number {
  const t = Math.max(0, Math.min(1, ms / LENS_CATCH_UP));
  return 1 - t * t * (3 - 2 * t);
}
