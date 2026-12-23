import { HOME_UI, SKY_UI, type HomeTimeline, type SkyDay } from '@clarity/data';
import { diffDays, formatCents, formatShortDate, formatWeekdayDate, type CurrencyCode, type ISODate } from '@clarity/shared';
import type { CSSProperties } from 'react';
import { RollDigits } from './RollDigits';
import { useSunDay } from './useSunDay';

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
export function SunArc({ line, days, end, today, currency, showLow }: { line: HomeTimeline; days: SkyDay[]; end: ISODate; today: ISODate; currency: CurrencyCode; showLow: boolean }) {
  const { i, last, day, pct, held, setPicked, setTouched, hand } = useSunDay({ line, days });
  const low = `${HOME_UI.lowest(line.low.date)} ${formatCents(line.low.cents, currency)}`;
  const isHit = (date: ISODate) => i > 0 && diffDays(date, today) === i;
  const balance = day ? formatCents(day.cents, currency) : '';
  const title = i === 0 ? SKY_UI.now : day ? formatWeekdayDate(day.date) : '';
  return (
    <>
      <div className={`tl arc ${held ? 'held' : ''} ${showLow && low.length > 26 ? 'tl-long' : ''}`} data-testid="timeline" {...hand}>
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
      {day && <p className="arc-note" data-testid="sky-day">{i === 0 ? SKY_UI.hint : <><b>{SKY_UI.day(day, currency)}</b> {SKY_UI.projected}</>}</p>}
    </>
  );
}
