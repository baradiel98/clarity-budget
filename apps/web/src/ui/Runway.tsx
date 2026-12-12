import type { UpcomingItem } from '@clarity/engine';
import { formatCents, formatShortDate, tr } from '@clarity/shared';

/** Whole days from `a` to `b` (ISO dates, no time zone involved). */
function daysBetween(a: string, b: string): number {
  const t = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/**
 * Phase 10I: the "runway", Safe to Spend's period drawn as a line from today to its last day. Paydays sit above the
 * line, bills and transfers below it, and the lowest point is marked (its amount and date are on Safe to Spend's own
 * low-point line, shown under the runway with a matching marker). Every mark comes from the dashboard's own
 * items (`upcoming` and `upcomingLater`, cash items only) and Safe to Spend's own low point; nothing is recalculated.
 * The picture is described in words for screen readers.
 */
export function Runway({ today, end, items, low, currency }: {
  today: string;
  end: string;
  items: readonly UpcomingItem[];
  low: { date: string; cents: number };
  currency: string;
}) {
  const span = Math.max(1, daysBetween(today, end));
  const pos = (date: string) => `${(Math.min(span, Math.max(0, daysBetween(today, date))) / span) * 100}%`;
  const inRange = items.filter((u) => u.affectsCash && u.status !== 'skipped' && u.date >= today && u.date <= end);
  const ins = inRange.filter((u) => u.isIncome);
  const outs = inRange.filter((u) => !u.isIncome);
  const lowText = formatCents(low.cents, currency);
  const summary = tr(`From today to ${formatShortDate(end)}: ${ins.length} payday${ins.length === 1 ? '' : 's'} and ${outs.length} bill${outs.length === 1 ? '' : 's'} or transfer${outs.length === 1 ? '' : 's'}; lowest ${lowText} on ${formatShortDate(low.date)}.`, `De hoy al ${formatShortDate(end)}: ${ins.length} día${ins.length === 1 ? '' : 's'} de pago y ${outs.length} factura${outs.length === 1 ? '' : 's'} o transferencia${outs.length === 1 ? '' : 's'}; lo más bajo ${lowText} el ${formatShortDate(low.date)}.`);
  return (
    <div className="runway" data-testid="runway">
      <div className="rw-pic" role="img" aria-label={summary}>
        <div className="rw-track" />
        {ins.map((u) => <i key={u.id} className="rw-tick rw-in" style={{ left: pos(u.date) }} />)}
        {outs.map((u) => <i key={u.id} className="rw-tick rw-out" style={{ left: pos(u.date) }} />)}
        <i className={`rw-low ${low.cents < 0 ? 'short' : ''}`} style={{ left: pos(low.date) }} data-testid="runway-low" />
        <span className="rw-edge" style={{ left: 0 }} aria-hidden>{tr('Today', 'Hoy')}</span>
        <span className="rw-edge" style={{ right: 0 }} aria-hidden>{formatShortDate(end)}</span>
      </div>
      <div className="rw-legend" aria-hidden>
        <span><i className="in" />{tr('Paydays', 'Días de pago')}</span><span><i className="out" />{tr('Bills and transfers', 'Facturas y transferencias')}</span>
      </div>
    </div>
  );
}
