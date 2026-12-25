/** The bar's shape and motion as plain numbers, apart from any drawing, so that they can be tested. All lengths are CSS px. */

/** One tab's width, the space around the tabs inside the bar, and the bar's height. Three tabs: 274 by 62. */
export const TAB = 86, INSET = 4, SIDE = 8, HEIGHT = 62;
export const barWidth = (tabs: number): number => TAB * tabs + 2 * SIDE;
export const centreOf = (tab: number): number => SIDE + TAB * (tab + 0.5);

/** The resting pill overlaps the space at the sides, so its margin is the same all round. */
export const PILL = { w: TAB + 2 * (SIDE - INSET), h: HEIGHT - 2 * INSET };
/** How much larger the lens is than the pill, how much the tab in its middle is enlarged, and how much the whole bar swells. */
export const GROW = { w: 24, h: 20 }, ZOOM = 1.23, BAR_GROW = 1.05;
/** Where a place in the resting bar is once the bar has swollen, and back. The bar grows from its middle. */
export const swollen = (x: number, lift: number, tabs: number): number => { const mid = barWidth(tabs) / 2; return mid + (x - mid) * (1 + (BAR_GROW - 1) * lift); };
export const unswollen = (x: number, lift: number, tabs: number): number => { const mid = barWidth(tabs) / 2; return mid + (x - mid) / (1 + (BAR_GROW - 1) * lift); };

/** A finger must rest this long before the lens rises (ms), or move this far (px). Less than both is a tap, which raises it once let go. */
export const HOLD_MS = 130, MOVE_PX = 4;
/** After a tap the lens stays up this long (ms), so that the drop travels as glass, lands full and then settles. */
export const HOP_MS = 320;
/** Let go this far (px) from the tab's middle or further, the lens stays up a moment for the way there. */
export const FAR_PX = 50, FAR_MS = 110;

/** Springs for Motion. The lens rises fast without swinging past; the pill lands with a little life. */
export const SPRINGS = {
  slide: { type: 'spring', stiffness: 330, damping: 31 },
  reach: { type: 'spring', stiffness: 420, damping: 34 },
  rise: { type: 'spring', stiffness: 520, damping: 32 },
  sink: { type: 'spring', stiffness: 300, damping: 30 },
  stretch: { stiffness: 260, damping: 17 },
} as const;

export const nearestTab = (x: number, tabs: number): number => Math.max(0, Math.min(tabs - 1, Math.round((x - SIDE) / TAB - 0.5)));

/** Past the first and last tab the lens follows less and less, and never further than `give`. */
export function within(x: number, tabs: number, give = 14): number {
  const low = centreOf(0), high = centreOf(tabs - 1), soft = (over: number) => (give * over) / (over + give * 2);
  return x < low ? low - soft(low - x) : x > high ? high + soft(x - high) : x;
}

/** Speed (px a second) as a share of the most the drop is stretched by. */
export const stretchFor = (speed: number): number => Math.min(1, Math.abs(speed) / 900);

/** Half the lens's width and height: wider and lower as it speeds up, so its area stays about the same. */
export function lensHalf(lift: number, stretch: number): { w: number; h: number } {
  const s = stretch * Math.max(0, Math.min(1, lift));
  return { w: ((PILL.w + GROW.w * lift) / 2) * (1 + 0.13 * s), h: ((PILL.h + GROW.h * lift) / 2) * (1 - 0.1 * s) };
}

/** Where an arrow key goes: round from the last tab to the first. Null for any other key. */
export function keyTo(key: string, at: number, tabs: number): number | null {
  if (key === 'ArrowRight') return (at + 1) % tabs;
  if (key === 'ArrowLeft') return (at + tabs - 1) % tabs;
  return key === 'Home' ? 0 : key === 'End' ? tabs - 1 : null;
}
