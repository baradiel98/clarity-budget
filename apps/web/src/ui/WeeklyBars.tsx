import type { WeeklySpending } from '@clarity/data';
import { formatCents, formatShortDate, monthNameLong, tr } from '@clarity/shared';
import type { CSSProperties } from 'react';

/** "Nov 1–7": the week's days, the month once. */
const days = (from: string, to: string) => tr(`${formatShortDate(from)}–${Number(to.slice(8))}`, `${Number(from.slice(8))}–${formatShortDate(to)}`);

/**
 * Phase 12D: this month's spending by week (days 1–7 … 29–end) against last month's same weeks. Phase 29 (owner: "the bars do
 * not look right"): one row per week with two bars on one scale from zero, this month in blue over last month in grey,
 * each with its amount beside it. A week that has not started has no bar of its own and says so.
 */
export function WeeklyBars({ w, currency, today }: { w: WeeklySpending; currency: string; today: string }) {
  const f = (c: number) => formatCents(c, currency);
  const now = monthNameLong(Number(w.weeks[0]!.from.slice(5, 7)));
  const last = monthNameLong(w.lastMonthLabel.m);
  const max = Math.max(1, ...w.weeks.map((x) => Math.max(x.cents ?? 0, x.lastMonthCents)));
  const longest = Math.max(...w.weeks.flatMap((x) => [f(x.cents ?? 0).length, f(x.lastMonthCents).length]));
  const size = (c: number) => ({ '--w': Math.max(0, c) / max }) as CSSProperties;
  return (
    <div className="wkb" data-testid="weekly-bars" style={{ '--room': `${12 + longest * 9}px` } as CSSProperties}>
      <div className="wkb-key" aria-hidden><span><i className="now" />{now}</span><span><i className="was" />{last}</span></div>
      <ul data-testid="weekly-list" aria-label={tr('Spending by week', 'Gasto por semana')}>
        {w.weeks.map((x) => (
          <li key={x.from} className={x.cents === null ? 'next' : undefined}>
            <span className="wkb-day">{days(x.from, x.to)}{x.cents === null ? <small> {tr('not started', 'sin empezar')}</small> : x.to > today && <small> {tr('so far', 'hasta ahora')}</small>}</span>
            <span className="wkb-bars">
              {x.cents !== null && <span className="wkb-now" style={size(x.cents)}><i aria-hidden /><span className="sr-only"> {now} </span><b className="num">{f(x.cents)}</b></span>}
              <span className="wkb-was" style={size(x.lastMonthCents)}><i aria-hidden /><span className="sr-only"> {last} </span><span className="num">{f(x.lastMonthCents)}</span></span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
