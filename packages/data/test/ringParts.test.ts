import { describe, expect, it } from 'vitest';
import { RING_SHOWN, ringColors, ringParts } from '../src';

/** Phase 29: how Budget's ring is grouped and coloured. Amounts by hand. */
const slices = (...cents: number[]) => { const t = cents.reduce((a, b) => a + b, 0); return cents.map((c, i) => ({ id: `c${i + 1}`, name: `C${i + 1}`, cents: c, pct: Math.round((c * 100) / t) })); };

describe('ringParts', () => {
  it('up to six categories are each drawn on their own', () => {
    expect(ringParts(slices(500), 500)).toEqual({ parts: [{ key: 'c1', id: 'c1', cents: 500, rest: false }], rest: null });
    const six = ringParts(slices(60, 50, 40, 30, 20, 10), 210);
    expect(six.parts.map((p) => p.key)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    expect(six.rest).toBeNull();
  });
  it('from seven, the rest are one part: their exact sum, and that sum’s own share', () => {
    const r = ringParts(slices(145000, 11645, 5010, 4820, 2450, 1899, 1549), 172373); // the sample November
    expect(r.parts).toHaveLength(RING_SHOWN + 1);
    expect(r.rest).toEqual({ count: 2, cents: 3448, pct: 2 }); // 18.99 + 15.49 = 34.48; 34.48 / 1,723.73 = 2.0003%
    expect(r.parts.reduce((n, p) => n + p.cents, 0)).toBe(172373); // nothing lost
  });
  it('nothing recorded draws nothing', () => expect(ringParts([], 0)).toEqual({ parts: [], rest: null }));
  it('spending without a category keeps its own key', () => expect(ringParts([{ id: null, name: 'Uncategorized', cents: 5, pct: 100 }], 5).parts[0]!.key).toBe('none'));
});

describe('ringColors', () => {
  it('a category keeps its Spent colour on another tab, and no two shown are alike', () => {
    const base = ['rent', 'food', 'out', 'bus', 'shop', 'health', 'subs'];
    expect([...ringColors(base, base).values()]).toEqual([1, 2, 3, 4, 5, 6].map((n) => `var(--ring-${n})`));
    const planned = ringColors(['food', 'subs', 'out', 'gym', 'shop', 'bus'], base);
    expect([...planned]).toEqual([['food', 'var(--ring-2)'], ['subs', 'var(--ring-1)'], ['out', 'var(--ring-3)'], ['gym', 'var(--ring-6)'], ['shop', 'var(--ring-5)'], ['bus', 'var(--ring-4)']]);
  });
  it('works with nothing spent yet', () => expect(new Set(ringColors(['a', 'b', 'c'], []).values()).size).toBe(3));
});
