import { ChevronDown } from 'lucide-react';
import { weekDays, type WeekBucket, type WeeklySpending } from '@clarity/data';
import { formatCents, monthNameLong, tr } from '@clarity/shared';
import { motion } from 'motion/react';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { SETTLE } from '../lib/springs';
import { Money } from './Money';
import { Bar } from './Sprung';
import { Unfold } from './Unfold';

const BAR: CSSProperties = { borderTopLeftRadius: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6, borderBottomLeftRadius: 3 };

/**
 * Phase 12D: this month's spending by week (days 1–7 … 29–end) against last month's same weeks. Phase 29 (owner: "the bars do
 * not look right"): one row per week with two bars on one scale from zero, this month in blue over last month in grey,
 * each with its amount beside it. A week that has not started has no bar of its own and says so.
 * Phase 31: with `detail`, a week with spending is a button that grows into a card of what made it up.
 */
export function WeeklyBars({ w, currency, today, detail }: { w: WeeklySpending; currency: string; today: string; detail?: (week: WeekBucket) => ReactNode }) {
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
          <Week key={x.from} next={x.cents === null} detail={x.cents !== null && (x.cents !== 0) && detail ? () => detail(x) : undefined} chevron={!!detail}>
            <span className="wkb-day">{weekDays(x.from, x.to)}{x.cents === null ? <small> {tr('not started', 'sin empezar')}</small> : x.to > today && <small> {tr('so far', 'hasta ahora')}</small>}</span>
            <span className="wkb-bars">
              {x.cents !== null && <span className="wkb-now" style={size(x.cents)}><Bar on={`${x.cents}/${max}`} style={BAR} /><span className="sr-only"> {now} </span><motion.b layout="position" layoutDependency={`${x.cents}/${max}`} transition={SETTLE} className="num"><Money cents={x.cents} currency={currency} /></motion.b></span>}
              <span className="wkb-was" style={size(x.lastMonthCents)}><Bar on={`${x.lastMonthCents}/${max}`} style={BAR} /><span className="sr-only"> {last} </span><motion.span layout="position" layoutDependency={`${x.lastMonthCents}/${max}`} transition={SETTLE} className="num"><Money cents={x.lastMonthCents} currency={currency} /></motion.span></span>
            </span>
          </Week>
        ))}
      </ul>
    </div>
  );
}

/** One week's row. The card under it is worked out only while it is open. */
function Week({ next, detail, chevron, children }: { next: boolean; detail: (() => ReactNode) | undefined; chevron: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const cls = `wkb-row ${chevron ? 'with-chev' : ''}`;
  if (!detail) return <li className={next ? 'next' : undefined}><div className={cls}>{children}</div></li>;
  return (
    <li className={open ? 'open' : undefined}>
      <button type="button" className={cls} data-testid="week-open" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)}>{children}<ChevronDown size={18} aria-hidden className="wkb-chev" /></button>
      <Unfold open={open}>{() => <div id={id}>{detail()}</div>}</Unfold>
    </li>
  );
}
