import { describe, expect, it } from 'vitest';
import { relativeDay } from '../src';

describe('relativeDay (Phase 12C)', () => {
  it('words for today, tomorrow, later and earlier (Fri, Nov 13, 2026)', () => {
    const T = '2026-11-13';
    expect(['2026-11-13', '2026-11-14', '2026-11-18', '2026-11-30', '2026-12-01', '2026-11-12', '2026-11-10'].map((d) => relativeDay(d, T)))
      .toEqual(['Today', 'Tomorrow', 'In 5 days', 'In 17 days', 'In 18 days', 'Yesterday', '3 days ago']);
  });
  it('counts across a year end', () => {
    expect(relativeDay('2027-01-01', '2026-12-30')).toBe('In 2 days');
  });
});
