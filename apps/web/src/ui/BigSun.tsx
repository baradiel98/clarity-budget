import { SKY_UI, type FilmMode, type HomeTimeline, type SkyDay } from '@clarity/data';
import { formatCents, formatWeekdayDate, type CurrencyCode } from '@clarity/shared';
import type { CSSProperties, ReactNode } from 'react';
import { RollDigits } from './RollDigits';
import { useSunDay } from './useSunDay';

/**
 * Phase 44: the starter page's sun. Today it holds what `children` says (Safe to Spend); a swipe across it goes through the
 * days as on Home, and then it holds that day's projected balance instead, named by its date. It climbs to the middle of the
 * period and comes down again. The words stay where they are; only the sun moves.
 */
export function BigSun({ line, days, currency, tour, tag, children }: { line: HomeTimeline; days: SkyDay[]; currency: CurrencyCode; tour: FilmMode; tag: string; children: ReactNode }) {
  const { i, last, day, pct, held, touched, setPicked, setTouched, hand } = useSunDay({ line, days, tour, tap: false });
  const balance = day ? formatCents(day.cents, currency) : '';
  const title = i === 0 ? SKY_UI.now : day ? formatWeekdayDate(day.date) : '';
  return (
    <div className={`bs ${held ? 'held' : ''}`} data-testid="timeline" {...hand}>
      <div className="orb bs-orb" role="img" aria-label={line.summary} style={{ '--up': Math.sin((Math.PI * pct) / 100) } as CSSProperties} data-testid="sun" data-day={i}><i /><i /><i /><i /></div>
      <div className="bs-in">
        {i === 0 || !day ? children : (
          <div className="bs-day" aria-hidden data-testid="sky-balance" data-amount={balance}>
            <span className="orb-k">{title}</span>
            <b className="orb-v" style={{ '--len': balance.length } as CSSProperties}><RollDigits text={balance} /></b>
          </div>
        )}
        <small className="bs-tag">{tag}</small>
        {day && <p className="bs-note" data-testid="sky-day">{i === 0 ? SKY_UI.hint : tour === 'done' && !touched ? <>{SKY_UI.projected}<br />{SKY_UI.hint}</> : <><b>{SKY_UI.day(day, currency)}</b> {SKY_UI.projected}</>}</p>}
      </div>
      <input className="arc-range" type="range" min={0} max={last} step={1} value={i} onFocus={() => setTouched(true)} onChange={(e) => setPicked(Number(e.target.value))} aria-label={SKY_UI.slider} aria-valuetext={day ? `${title}: ${balance}. ${i === 0 ? '' : SKY_UI.day(day, currency)}`.trim() : undefined} data-testid="sky-range" />
    </div>
  );
}
