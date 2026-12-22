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
