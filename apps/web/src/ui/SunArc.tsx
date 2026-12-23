import { HOME_UI, SKY_UI, skyRiseAt, skyRiseDay, type FilmMode, type HomeTimeline, type SkyDay } from '@clarity/data';
import { diffDays, formatCents, formatShortDate, formatWeekdayDate, type CurrencyCode, type ISODate } from '@clarity/shared';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { RollDigits } from './RollDigits';

const TOP = 150, RISE = 118;
/** How far the path starts from the sides (`.arc .tl-pic` in daybreak.css). */
const EDGE = 22;
/** Height of the arc at `pct` (0 = today, 100 = the last day). */
const y = (pct: number) => TOP - Math.sin((Math.PI * pct) / 100) * RISE;
const PATH = `M${Array.from({ length: 61 }, (_, i) => `${(i / 60) * 100} ${y((i / 60) * 100).toFixed(2)}`).join('L')}`;
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const spot = (pct: number): CSSProperties => ({ left: `${pct}%`, top: y(pct) });

/** A label kept inside the line: centred on its mark, never past `lead` px from the left or `trail` px from the right. */
const at = (pct: number, text: string, lead = 0, trail = 0): CSSProperties => {
  const w = Math.ceil(text.length * 7.4);
  return { left: `clamp(${lead}px, calc(${EDGE}px + (100% - ${2 * EDGE}px) * ${pct / 100} - ${w / 2}px), calc(100% - ${w + trail}px))`, width: w };
};

/**
 * Phase 27 (owner: "can you make the sun draggable and movable with a swipe?"): Safe to Spend's period as the sun's path.
 * Swiping anywhere on the sky moves the sun a day at a time; a tap goes to that day; up and down still scrolls the page.
 * The same control is a slider for keyboards and screen readers. Paydays are the large green dots, bills and transfers
 * the small ones, the ring is the lowest point. Marks come from `buildHomeTimeline`, balances from `buildSkyDays`.
 */
export function SunArc({ line, days, end, today, currency, showLow, tour }: { line: HomeTimeline; days: SkyDay[]; end: ISODate; today: ISODate; currency: CurrencyCode; showLow: boolean; /** The starter page's tour: it starts from today, and when it has played the sun rises. Any touch, click or key takes over. */ tour?: FilmMode }) {
  const [picked, setPicked] = useState(0);
  const [held, setHeld] = useState(false);
  const drag = useRef<{ x: number; from: number; step: number; left: number; moved: boolean } | null>(null);
  const last = Math.max(0, days.length - 1);
  const i = Math.min(picked, last);
  const day = days[i];
  const pct = last ? (i / last) * 100 : 0;
  const low = `${HOME_UI.lowest(line.low.date)} ${formatCents(line.low.cents, currency)}`;
  const go = (n: number) => {
    const next = Math.max(0, Math.min(last, Math.round(n)));
    if (next !== i) { setPicked(next); if (drag.current) navigator.vibrate?.(4); }
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !last) return;
    setTouched(true);
    const box = e.currentTarget.querySelector('.tl-pic')!.getBoundingClientRect();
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
      go(g.moved || Math.abs(dx) > 4 ? g.from + dx / g.step : (e.clientX - g.left) / g.step);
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
  const isHit = (date: ISODate) => i > 0 && diffDays(date, today) === i;
  const balance = day ? formatCents(day.cents, currency) : '';
  const title = i === 0 ? SKY_UI.now : day ? formatWeekdayDate(day.date) : '';
  return (
    <>
      <div className={`tl arc ${held ? 'held' : ''} ${showLow && low.length > 26 ? 'tl-long' : ''}`} data-testid="timeline" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="tl-pic" role="img" aria-label={line.summary}>
          <svg viewBox="0 0 100 160" preserveAspectRatio="none" aria-hidden><path className="arc-path" d={PATH} /></svg>
          <i className="arc-ground" />
          {line.bills.map((m) => <i key={m.id} className={`tl-bill ${isHit(m.date) ? 'hit' : ''}`} style={spot(m.pct)} />)}
          {line.paydays.map((m) => <i key={m.id} className={`tl-pay ${isHit(m.date) ? 'hit' : ''}`} style={spot(m.pct)} />)}
          <i className={`tl-low ${line.low.cents < 0 ? 'short' : ''}`} style={spot(line.low.pct)} data-testid="timeline-low" />
          <span className="sun" style={{ '--sun-at': pct, '--x': `${pct}%`, '--y': `${y(pct)}px` } as CSSProperties} data-testid="sun" data-day={i}>
            <svg viewBox="-34 -34 68 68" width="68" height="68" aria-hidden>
              <circle className="sun-glow" r="31" />
              <g className="sun-rays">{RAYS.map((q) => <path key={q} d="M0 -25V-30" transform={`rotate(${q})`} />)}</g>
              <circle className="sun-disc" r="19" />
              <g className="sun-craters"><circle cx="-6" cy="-5" r="4" /><circle cx="7" cy="3" r="5" /><circle cx="-4" cy="9" r="2.6" /></g>
            </svg>
          </span>
        </div>
        {day && <div className="arc-day" aria-hidden data-testid="sky-balance" data-amount={balance}><small>{title}</small><b className={day.cents < 0 ? 'neg' : ''}><RollDigits text={balance} /></b></div>}
        <input className="arc-range" type="range" min={0} max={last} step={1} value={i} onFocus={() => setTouched(true)} onChange={(e) => setPicked(Number(e.target.value))} aria-label={SKY_UI.slider} aria-valuetext={day ? `${title}: ${balance}. ${i === 0 ? '' : SKY_UI.day(day, currency)}`.trim() : undefined} data-testid="sky-range" />
        <span aria-hidden className="tl-t tl-bot">{HOME_UI.today}</span>
        {showLow && <span className="tl-t tl-bot tl-lowest num" data-testid="sts-low" style={at(line.low.pct, low, 48, 62)}>{low}</span>}
        <span aria-hidden className="tl-t tl-bot tl-last">{formatShortDate(end)}</span>
      </div>
      {day && <p className="arc-note" data-testid="sky-day">{i === 0 ? SKY_UI.hint : tour === 'done' && !touched ? <>{SKY_UI.projected}<br />{SKY_UI.hint}</> : <><b>{SKY_UI.day(day, currency)}</b> {SKY_UI.projected}</>}</p>}
    </>
  );
}
