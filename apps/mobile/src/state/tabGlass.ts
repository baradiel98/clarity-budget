import type { TabSlot } from '@clarity/data';

/**
 * Phase 59: the sizes and springs of the bottom bar's glass lens on the phone. The same figures as the website's
 * (apps/web/src/ui/glassBar.ts, which the owner approved): change them there and here together.
 */

/** The row the tabs stand in (pt), the pill at rest in it, and the lens, a fifth taller than the 64 pt bar. */
export const ROW = 62, PILL = 50, TALL = 77;
/** How long a lens stays up at least, from the moment a finger comes down (ms): a tap is over too soon to see it. */
export const SHOWN = 380;
/** `beat` is how long a swing takes (s), `ease` 1 stops dead and less swings past; `far` is added for the far end of the bar. */
export const SLIDE = { beat: 0.35, far: 0.13, ease: 0.88 }, RISE = { beat: 0.31, ease: 0.8 }, SINK = { beat: 0.42, ease: 0.95 }, STRETCH = { beat: 0.38, ease: 0.8 };
const ZOOM = 0.23, LEAST = 0.1, CLEAR = 18;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Those springs in the words of React Native's `Animated.spring`. */
export function springOf({ beat, ease }: { beat: number; ease: number }) {
  const w = (2 * Math.PI) / beat;
  return { stiffness: w * w, damping: 2 * ease * w, mass: 1 };
}

/** How much the lens enlarges a name that is `half` wide on each side: 23 % for a short one, 10 % for a long one (from 72 pt). */
export const zoomOf = (half: number) => LEAST + (ZOOM - LEAST) * clamp((36 - half) / 9);

/**
 * The lens over a tab: as wide as the enlarged name needs, with some space between it and the rim. `x` is its left side.
 * `room` is how far it may reach on each side before it leaves the screen (the first and last tab): it is narrower there, but
 * never so narrow that it would cut the name.
 */
export function lensOver(tab: TabSlot, half: number, room = Infinity): TabSlot {
  const name = half * (1 + zoomOf(half)), reach = Math.min(Math.max(tab.w / 2 + 11, 46, name + CLEAR), Math.max(name + 10, room));
  return { x: tab.x + tab.w / 2 - reach, w: reach * 2 };
}

/** How far a trip goes: 0 next to nothing, 1 from three quarters of the bar. */
export const tripOf = (from: number, to: number, bar: number) => clamp(Math.abs(to - from) / Math.max(1, bar * 0.75));

/** How long the lens stays up after a tab is chosen (ms): long enough to be seen, and until it has arrived. */
export const sinkAfter = (sinceDown: number, trip: number) => Math.max(SHOWN - sinceDown, 240 + 130 * trip);

/**
 * The enlargement for every place of the lens's middle, as an interpolation: whole over a tab, and from one to the next in
 * between. `null` until there are two tabs in order (the phone refuses a range that does not rise).
 */
export function zoomRange(tabs: readonly TabSlot[], halves: readonly number[]): { inputRange: number[]; outputRange: number[] } | null {
  const inputRange = tabs.map((t) => t.x + t.w / 2);
  if (inputRange.length < 2 || inputRange.some((m, i) => i > 0 && !(m > inputRange[i - 1]!))) return null;
  return { inputRange, outputRange: tabs.map((_, i) => zoomOf(halves[i]!)) };
}

/** How far a lens at `at` (from the screen's left side) reaches to the nearer side of a screen `wide`, in a bar that swells by `swell`. */
export const roomAt = (at: number, wide: number, swell: number) => {
  const x = wide / 2 + (at - wide / 2) * swell;
  return Math.min(x, wide - x) / swell - 1;
};

/**
 * Where tab `i`'s name shows in the lens: whole while the lens is nearer to it than to the next, gone once it is over the next.
 * Long names stand close together (all the Spanish ones), and the first letters of the next one looked in.
 */
export function nameRange(tabs: readonly TabSlot[], i: number): { inputRange: number[]; outputRange: number[] } | null {
  const mid = (t: TabSlot) => t.x + t.w / 2, at = mid(tabs[i]!), before = tabs[i - 1], after = tabs[i + 1];
  const left = before ? at - mid(before) : 90, right = after ? mid(after) - at : 90;
  if (!(left > 0 && right > 0)) return null;
  return { inputRange: [at - left * 0.88, at - left * 0.62, at + right * 0.62, at + right * 0.88], outputRange: [0, 1, 1, 0] };
}
