import { describe, expect, it } from 'vitest';
import type { ISODate } from '@clarity/shared';
import { buildDemoWorkspace, buildHomeView, buildStarterFilm, FILM_CARDS, FILM_FILL, FILM_MS, FILM_SHOTS } from '../src';

const on = (iso: string) => { const t = iso as ISODate, w = buildDemoWorkspace(t, Date.parse(t)); return buildStarterFilm(w, buildHomeView(w, t).dashboard, t); };

/** Phase 34: the starter page's film. */
describe('starter film', () => {
  it('it sets off from the live card, visits every other card once, shows the whole board, and ends where it began', () => {
    expect(FILM_SHOTS.map((s) => s.to)).toEqual(['safe', 'board', 'next', 'ring', 'budgets', 'board', 'safe']);
    FILM_SHOTS.slice(1).forEach((s, i) => expect(s.at).toBeGreaterThanOrEqual(FILM_SHOTS[i]!.at + FILM_SHOTS[i]!.ms));
    const last = FILM_SHOTS.at(-1)!;
    expect(last.at + last.ms).toBe(FILM_MS);
    // a card starts to fill while the camera is on its way to it, never before
    for (const c of FILM_CARDS) { if (c === 'safe') continue; const s = FILM_SHOTS.find((x) => x.to === c)!; expect(FILM_FILL[c]).toBeGreaterThan(s.at); expect(FILM_FILL[c]).toBeLessThan(s.at + s.ms); }
  });
  it('the sample data’s own figures', () => {
    const f = on('2026-11-13')!;
    expect(f.next).toHaveLength(3);
    expect(f.next.map((r) => r.date)).toEqual([...f.next.map((r) => r.date)].sort());
    expect(f.share.spendingCents).toBe(172373); // November's spending, checked by hand in phase10i.spec.ts
    expect(f.tiles).toHaveLength(4);
  });
  it('any day of a year has a whole tour; the 1st shows the month before, and says so', () => {
    const none = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10)).filter((t) => on(t) === null);
    expect(none).toEqual([]);
    expect([on('2026-12-01')!.month, on('2026-12-02')!.month, on('2026-12-03')!.month, on('2026-01-01')!.month]).toEqual(['2026-11', '2026-11', '2026-12', '2025-12']);
  }, 60_000);
});
