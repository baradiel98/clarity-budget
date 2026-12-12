import type { WeeklySpending } from '@clarity/data';
import { formatCents, formatShortDate, monthNameLong, tr } from '@clarity/shared';

/**
 * Phase 12D (owner-approved combined design): this month's spending by week (days 1–7 … 29–end), last month's same
 * weeks as dashed outlines behind. Weeks that have not started are outlines only. One spoken label says it all.
 */
export function WeeklyBars({ w, currency }: { w: WeeklySpending; currency: string }) {
  const f = (c: number) => formatCents(c, currency);
  const last = monthNameLong(w.lastMonthLabel.m);
  const max = Math.max(1, ...w.weeks.map((x) => Math.max(x.cents ?? 0, x.lastMonthCents)));
  const label = tr(`Spending by week. ${w.weeks.map((x) => `${formatShortDate(x.from)} to ${formatShortDate(x.to)}: ${x.cents === null ? 'not started' : f(x.cents)} (${last} ${f(x.lastMonthCents)})`).join('; ')}.`, `Gasto por semana. ${w.weeks.map((x) => `${formatShortDate(x.from)} al ${formatShortDate(x.to)}: ${x.cents === null ? 'sin empezar' : f(x.cents)} (${last} ${f(x.lastMonthCents)})`).join('; ')}.`);
  return (
    <div className="wk12" role="img" aria-label={label} data-testid="weekly-bars">
      {w.weeks.map((x) => (
        <div key={x.from} className={`wk12-col ${x.cents === null ? 'future' : ''}`}>
          <div className="wk12-stack">
            <i className="wk12-last" style={{ height: `${(x.lastMonthCents / max) * 100}%` }} />
            {x.cents !== null && <i className="wk12-now" style={{ height: `${(x.cents / max) * 100}%` }} />}
          </div>
          <span className="wk12-day">{Number(x.from.slice(8))}–{Number(x.to.slice(8))}</span>
        </div>
      ))}
    </div>
  );
}

/** Phase 12D: the weeks that have started, each with last month's same week (the figures behind the bars). */
export function WeeklyList({ w, currency, today }: { w: WeeklySpending; currency: string; today: string }) {
  const f = (c: number) => formatCents(c, currency);
  const last = monthNameLong(w.lastMonthLabel.m);
  return (
    <ul className="wk12-list" data-testid="weekly-list">
      {w.weeks.filter((x) => x.cents !== null).map((x) => (
        <li key={x.from}>
          <span className="grow">{tr(`${formatShortDate(x.from)} to ${formatShortDate(x.to)}${x.to > today ? ', so far' : ''}`, `${formatShortDate(x.from)} al ${formatShortDate(x.to)}${x.to > today ? ', hasta ahora' : ''}`)}</span>
          <b className="num">{f(x.cents!)}</b>
          <span className="wk12-was num">{last} {f(x.lastMonthCents)}</span>
        </li>
      ))}
    </ul>
  );
}
