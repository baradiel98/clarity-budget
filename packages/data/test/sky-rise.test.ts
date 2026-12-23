import { describe, expect, it } from 'vitest';
import { SKY_RISE, skyRiseAt, skyRiseDay } from '../src';

/** Phase 34: the starter page's sun rises once by itself. */
const paydays = (...pct: number[]) => ({ paydays: pct.map((p) => ({ id: String(p), date: '2026-11-13' as const, pct: p })) });
describe('skyRiseDay', () => {
  it('the payday nearest the middle of the period', () => expect(skyRiseDay(paydays(12.5, 41.6667, 70.8333, 100), 48)).toBe(20));
  it('the middle when there is no payday, or only one today', () => { expect(skyRiseDay(paydays(), 48)).toBe(24); expect(skyRiseDay(paydays(0), 48)).toBe(24); });
});
describe('skyRiseAt', () => {
  it('waits on today, never goes back, and stops on its day', () => {
    expect(skyRiseAt(SKY_RISE.wait, 20)).toBe(0);
    expect(skyRiseAt(SKY_RISE.wait + SKY_RISE.ms / 2, 20)).toBe(10);
    const days = Array.from({ length: 80 }, (_, i) => skyRiseAt(i * 50, 20));
    expect(days.every((d, i) => i === 0 || d >= days[i - 1]!)).toBe(true);
    expect(days.at(-1)).toBe(20);
  });
});
