import { useLayoutEffect, useRef, useState } from 'react';
import type { BudgetPace } from '@clarity/data';

/**
 * Phase 12C (owner-approved combined design): budgeted spending this month added up day by day (solid), last month
 * faint, and an even pace through the budget (dotted), with a flag at today's point ("$176.75 under"). Every value
 * comes from `budgetPace` (the Budget definition). Decorative to assistive tech: the figure's label says it in words.
 */
export function PaceChart({ pace, flag, under, label, testId }: { pace: BudgetPace; flag: string; under: boolean; label: string; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0); // drawn once measured, so it never pushes a narrow card wider
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.round(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 150, top = 40, bottom = 8, pad = 8;
  const days = Math.max(pace.daysInMonth, pace.lastMonth.length);
  const max = Math.max(pace.budgetedCents, ...pace.thisMonth, ...pace.lastMonth, 1);
  const x = (d: number) => pad + ((d - 1) / Math.max(1, days - 1)) * (w - pad * 2);
  const y = (v: number) => H - bottom - (v / max) * (H - top - bottom);
  const line = (arr: number[]) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const tx = x(pace.day), ty = y(pace.spentCents);
  const flagW = 128;
  const flagLeft = Math.min(Math.max(tx - flagW / 2, 0), w - flagW);
  return (
    <div className={`pace ${under ? 'under' : 'over'}`} ref={box} role="img" aria-label={label} data-testid={testId}>
      {w > 0 && <>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
        <path className="pace-even" d={`M${x(1).toFixed(1)} ${y(pace.budgetedCents / pace.daysInMonth).toFixed(1)} L${x(pace.daysInMonth).toFixed(1)} ${y(pace.budgetedCents).toFixed(1)}`} />
        <path className="pace-last" d={line(pace.lastMonth)} />
        <path className="pace-now draw-in" pathLength={1} d={line(pace.thisMonth)} />
        <circle className="pace-dot" cx={tx} cy={ty} r={6} />
      </svg>
      <span className="pace-flag" style={{ left: flagLeft, top: Math.max(0, ty - 46), width: flagW }} data-testid="pace-flag">{flag}</span>
      </>}
    </div>
  );
}
