import { describe, expect, it } from 'vitest';
import { ringHit, ringParts, ringPick } from '../src';

const slices = [['rent', 7000], ['food', 1500], ['fun', 800], ['bus', 400], [null, 200], ['a', 60], ['b', 40]].map(([id, cents]) => ({ id, name: `N ${id}`, cents, pct: Math.round((cents as number) / 100) })) as never as Parameters<typeof ringPick>[0];
const TOTAL = 10000;
/** A touch in the middle of the ring's band, `deg` clockwise from the top. */
const touch = (deg: number, r = 0.85) => ringHit(ringParts(slices, TOTAL).parts, TOTAL, Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r);

describe('a chosen piece of the ring', () => {
  it('its own name, amount and share; one of the smallest lights the grey part; what is not in this ring is no choice', () => {
    expect(ringPick(slices, TOTAL, 'food')).toEqual({ key: 'food', part: 'food', name: 'N food', cents: 1500, pct: 15 });
    expect(ringPick(slices, TOTAL, 'none')).toMatchObject({ part: 'none', cents: 200 });
    expect(ringPick(slices, TOTAL, 'b')).toEqual({ key: 'b', part: 'rest', name: 'N b', cents: 40, pct: 0 });
    expect(ringPick(slices, TOTAL, 'rest')).toEqual({ key: 'rest', part: 'rest', name: '2 more categories', cents: 100, pct: 1 });
    expect(ringPick(slices, TOTAL, 'gone')).toBeNull();
    expect(ringPick(slices, TOTAL, null)).toBeNull();
    // six categories: each is drawn on its own, so there is no grey part to choose
    expect(ringPick(slices.slice(0, 6), 9960, 'rest')).toBeNull();
    expect(ringPick(slices.slice(0, 6), 9960, 'a')).toMatchObject({ part: 'a' });
  });
});

describe('the piece under a finger', () => {
  it('clockwise from the top: rent to 252 degrees, food to 306, fun to 334.8', () => {
    expect([touch(20), touch(180), touch(250), touch(255), touch(305), touch(320)]).toEqual(['rent', 'rent', 'rent', 'food', 'food', 'fun']);
  });
  it('the thin ones can be hit: within 8 degrees of their middle, the nearest', () => {
    // bus 334.8 to 349.2, none 349.2 to 356.4, the grey part 356.4 to 360
    expect([touch(342), touch(352.8), touch(358.2), touch(2)]).toEqual(['bus', 'none', 'rest', 'rest']);
    expect(touch(8)).toBe('rent');
  });
  it('inside is the centre, well outside is nothing', () => {
    expect([touch(90, 0), touch(90, 0.55), touch(90, 1.05), touch(90, 1.2)]).toEqual(['centre', 'centre', 'rent', null]);
    expect(touch(NaN)).toBeNull();
  });
});
