import { skyRiseAt, skyRiseDay, type FilmMode, type HomeTimeline, type SkyDay } from '@clarity/data';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

/**
 * The day the sun is on, and how a hand moves it: Home's arc (SunArc) and the starter page's big sun (BigSun) share it.
 * A swipe goes a day at a time; with `tap`, a tap goes to the day under it. `tour` is the starter page's: it starts from
 * today, and when it has played the sun rises to a payday. Any touch, click or key takes it over for good.
 */
export function useSunDay({ line, days, tour, tap = true }: { line: HomeTimeline; days: SkyDay[]; tour?: FilmMode; tap?: boolean }) {
  const [picked, setPicked] = useState(0);
  const [held, setHeld] = useState(false);
  const drag = useRef<{ x: number; from: number; step: number; left: number; moved: boolean } | null>(null);
  const last = Math.max(0, days.length - 1);
  const i = Math.min(picked, last);
  const day = days[i];
  const pct = last ? (i / last) * 100 : 0;
  const go = (n: number) => {
    const next = Math.max(0, Math.min(last, Math.round(n)));
    if (next !== i) { setPicked(next); if (drag.current) navigator.vibrate?.(4); }
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !last) return;
    setTouched(true);
    const box = (e.currentTarget.querySelector('.tl-pic') ?? e.currentTarget).getBoundingClientRect();
    drag.current = { x: e.clientX, from: i, step: box.width / last, left: box.left, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dx) > 4) { g.moved = true; setHeld(true); }
    if (g.moved) go(g.from + dx / g.step);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (g && e.type === 'pointerup') {
      // a quick flick can send its whole movement with the release: it is still a swipe from where the sun was, not a tap
      const dx = e.clientX - g.x;
      if (g.moved || Math.abs(dx) > 4) go(g.from + dx / g.step);
      else if (tap) go((e.clientX - g.left) / g.step);
    }
    drag.current = null;
    setHeld(false);
  };
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (tour === 'playing') { setPicked(0); setTouched(false); } }, [tour]);
  // the rise. `touched` ends it where it is; with Reduce Motion there is none
  useEffect(() => {
    if (tour !== 'done' || touched || !last || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = skyRiseDay(line, last);
    let id = 0, t0: number | null = null;
    const step = (t: number) => { const n = skyRiseAt(t - (t0 ??= t), to); setPicked(n); if (n < to) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [tour, touched, last, line]);
  return { i, last, day, pct, held, touched, setPicked, setTouched, hand: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}
