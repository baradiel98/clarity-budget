import { tr } from '@clarity/shared';
import type { SpendingShare } from './reportsView';

type Slice = SpendingShare['slices'][number];
/** The largest categories drawn and listed on their own; the rest are one grey part (never for a single category). */
export const RING_SHOWN = 5;
export interface RingPart { key: string; id: string | null; cents: number; rest: boolean }

/** Phase 29: how the ring is drawn. Amounts are the slices' own; the grey part is their sum, its share by the same rule. */
export function ringParts(slices: readonly Slice[], totalCents: number): { parts: RingPart[]; rest: { count: number; cents: number; pct: number } | null } {
  const group = slices.length > RING_SHOWN + 1;
  const top = (group ? slices.slice(0, RING_SHOWN) : slices).map((s) => ({ key: s.id ?? 'none', id: s.id, cents: s.cents, rest: false }));
  if (!group) return { parts: top, rest: null };
  const others = slices.slice(RING_SHOWN);
  const cents = others.reduce((n, s) => n + s.cents, 0);
  return { parts: [...top, { key: 'rest', id: null, cents, rest: true }], rest: { count: others.length, cents, pct: Math.round((cents * 100) / totalCents) } };
}

/**
 * Which of the ring's six colours each category drawn on its own takes (1 to 6). A category among the Spent tab's largest
 * keeps that colour on every tab; the others take the colours left over. Never two alike.
 */
export function ringNumbers(ids: readonly (string | null)[], base: readonly (string | null)[]): Map<string | null, number> {
  const max = RING_SHOWN + 1;
  const shown = ids.slice(0, max);
  const own = new Map(base.slice(0, max).map((id, i) => [id, i + 1]));
  const taken = new Set(shown.map((id) => own.get(id)).filter((n) => n !== undefined));
  const free = Array.from({ length: max }, (_, i) => i + 1).filter((n) => !taken.has(n));
  return new Map(shown.map((id) => [id, own.get(id) ?? free.shift()!]));
}
/** The same as the website's colours, `--ring-1` … `--ring-6` in daybreak.css. */
export const ringColors = (ids: readonly (string | null)[], base: readonly (string | null)[]) => new Map([...ringNumbers(ids, base)].map(([id, n]) => [id, `var(--ring-${n})`]));

/** What the ring's centre says for a chosen category (`none`: without one) or for the grey part (`rest`). `part` is the piece of the ring it belongs to. */
export interface RingPick { key: string; part: string; name: string; cents: number; pct: number }
/** `null` when nothing is chosen, or the choice is not in this ring (another tab or month): the centre shows the total. */
export function ringPick(slices: readonly Slice[], totalCents: number, key: string | null): RingPick | null {
  if (key === null) return null;
  const { parts, rest } = ringParts(slices, totalCents);
  if (key === 'rest') return rest && { key, part: key, name: RING_UI.more(rest.count), cents: rest.cents, pct: rest.pct };
  const i = slices.findIndex((s) => (s.id ?? 'none') === key), s = slices[i];
  return s ? { key, part: rest && i >= parts.length - 1 ? 'rest' : key, name: s.name, cents: s.cents, pct: s.pct } : null;
}

/** A piece narrower than this is hard to hit: a touch this close to its middle counts as on it. Degrees. */
const THIN = 16;
/**
 * The piece under a touch at `x`, `y` from the ring's middle, in shares of its outer radius. `centre` inside the ring,
 * `null` outside it. The pieces go clockwise from the top.
 */
export function ringHit(parts: readonly RingPart[], totalCents: number, x: number, y: number): string | null {
  const far = Math.hypot(x, y);
  if (!(far <= 1.1)) return null; // also a press that came without a place
  if (far < 0.6) return 'centre';
  const at = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  let from = 0, under: string | null = null, thin: { key: string; off: number } | null = null;
  for (const p of parts) {
    const wide = (p.cents / totalCents) * 360, d = Math.abs(at - (from + wide / 2)), off = Math.min(d, 360 - d);
    if (at >= from && at < from + wide) under = p.key;
    if (wide < THIN && off <= THIN / 2 && (!thin || off < thin.off)) thin = { key: p.key, off };
    from += wide;
  }
  return thin?.key ?? under ?? parts.at(-1)?.key ?? null;
}

export const RING_UI = {
  more: (n: number) => tr(`${n} more categories`, `${n} categorías más`),
  get hint() { return tr('Tap a color or a category to see it in the center.', 'Toca un color o una categoría para verla en el centro.'); },
};
