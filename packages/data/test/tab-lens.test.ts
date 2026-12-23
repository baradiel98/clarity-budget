import { describe, expect, it } from 'vitest';
import { lensCatchUp, LENS_CATCH_UP, lensAt } from '../src';

/** Phase 33: the bottom bar's slider under a finger. */
const TABS = [{ x: 5, w: 45 }, { x: 50, w: 85 }, { x: 135, w: 75 }, { x: 210, w: 85 }, { x: 295, w: 65 }]; // centres 27.5, 92.5, 172.5, 252.5, 327.5

describe('lensAt', () => {
  it('on a tab’s centre it is exactly that tab', () => {
    for (const t of TABS) expect(lensAt(t.x + t.w / 2, TABS)).toEqual(t);
  });
  it('half way between two tabs it is centred under the finger with the width half way', () => {
    expect(lensAt(60, TABS)).toEqual({ x: 27.5, w: 65 }); // (45 + 85) / 2
  });
  it('a steady finger moves it steadily: always forward, never more than a little faster than the finger', () => {
    let before = lensAt(27.5, TABS);
    for (let at = 28.5; at <= 327.5; at++) {
      const now = lensAt(at, TABS), step = now.x + now.w / 2 - (before.x + before.w / 2);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(1.5);
      before = now;
    }
  });
  it('stays inside the row past either end, and is never narrower than asked', () => {
    expect(lensAt(-80, TABS)).toEqual({ x: 5, w: 45 });
    expect(lensAt(900, TABS)).toEqual({ x: 295, w: 65 });
    expect(lensAt(-80, TABS, 64)).toEqual({ x: 5, w: 64 });
    expect(lensAt(10, [], 64)).toEqual({ x: -22, w: 64 });
  });
});
it('lensCatchUp: all of the distance at first, less at each moment, none at the end', () => {
  const at = Array.from({ length: 14 }, (_, i) => lensCatchUp(i * 20));
  expect(at[0]).toBe(1);
  expect(at.at(-1)).toBe(0);
  expect(lensCatchUp(LENS_CATCH_UP * 9)).toBe(0);
  expect(at.every((v, i) => i === 0 || v < at[i - 1]!)).toBe(true);
});
