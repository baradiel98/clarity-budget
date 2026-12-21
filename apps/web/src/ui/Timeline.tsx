import { HOME_UI, type HomeTimeline } from '@clarity/data';
import { formatCents, formatShortDate, type CurrencyCode, type ISODate } from '@clarity/shared';
import type { CSSProperties } from 'react';

/** A label kept inside the line: centred on its mark, never past `lead` px from the left or `trail` px from the right. */
const at = (pct: number, text: string, lead = 0, trail = 0): CSSProperties => {
  const w = Math.ceil(text.length * 7.4);
  return { left: `clamp(${lead}px, calc(${pct}% - ${w / 2}px), calc(100% - ${w + trail}px))`, width: w };
};

/**
 * Phase 23: Safe to Spend's period on its blue card. Bright from today to the lowest point, then faded to the last
 * day; paydays are green pins above, bills and transfers ticks below, and the lowest point is a ring with its date and
 * amount. Phones name the first payday; wide cards name each one that has room. The picture is described in words for
 * screen readers; every mark comes from `buildHomeTimeline`.
 */
export function Timeline({ line, end, currency, showLow }: { line: HomeTimeline; end: ISODate; currency: CurrencyCode; showLow: boolean }) {
  const low = `${HOME_UI.lowest(line.low.date)} ${formatCents(line.low.cents, currency)}`;
  let last = -100;
  const named = line.paydays.map((p, i) => { const ok = i === 0 || p.pct - last >= 14; if (ok) last = p.pct; return { ...p, text: i === 0 ? HOME_UI.payday(p.date) : formatShortDate(p.date), ok }; });
  return (
    <div className={`tl ${showLow && low.length > 26 ? 'tl-long' : ''}`} data-testid="timeline">
      <div className="tl-pic" role="img" aria-label={line.summary}>
        <i className="tl-track" /><i className="tl-done" style={{ width: `${line.low.pct}%` }} />
        {line.bills.map((m) => <i key={m.id} className="tl-bill" style={{ left: `${m.pct}%` }} />)}
        {line.paydays.map((m) => <i key={m.id} className="tl-pay" style={{ left: `${m.pct}%` }} />)}
        <i className={`tl-low ${line.low.cents < 0 ? 'short' : ''}`} style={{ left: `${line.low.pct}%` }} data-testid="timeline-low" />
      </div>
      {named.filter((m) => m.ok).map((m, i) => <span key={m.id} aria-hidden className={`tl-t tl-top ${i ? 'tl-wide' : ''}`} style={at(m.pct, m.text)}>{m.text}</span>)}
      <span aria-hidden className="tl-t tl-bot">{HOME_UI.today}</span>
      {showLow && <span className="tl-t tl-bot tl-lowest num" data-testid="sts-low" style={at(line.low.pct, low, 48, 62)}>{low}</span>}
      <span aria-hidden className="tl-t tl-bot tl-last">{formatShortDate(end)}</span>
    </div>
  );
}
