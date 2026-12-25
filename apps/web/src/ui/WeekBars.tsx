import { Bar } from './Sprung';
import type { WeekSpending } from '@clarity/data';
import { formatCents, formatWeekdayDate, tr } from '@clarity/shared';
import { Money } from './Money';

/** Corners are given here, one by one, for Motion to keep them round while a bar changes. */
const ROUND = { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomRightRadius: 6, borderBottomLeftRadius: 6 }, TOP = { ...ROUND, borderTopLeftRadius: 12, borderTopRightRadius: 12 };

/**
 * Phase 10J: "Spent in the last 7 days" (Home). One bar per day, stacked by category in the category's colour; the
 * headline is spending (purchases − refunds) over the same days. Figures come from `buildWeekSpending`; the picture is
 * described day by day for screen readers.
 */
export function WeekBars({ week, colors, names, currency }: {
  week: WeekSpending;
  colors: ReadonlyMap<string, string>;
  names: ReadonlyMap<string, string>;
  currency: string;
}) {
  const fmt = (c: number) => formatCents(c, currency);
  const described = week.days.map((d) => `${formatWeekdayDate(d.date)}: ${fmt(d.purchasesCents)}`).join('; ');
  const top = week.topDay;
  return (
    <div className="week" data-testid="week-spending">
      <div className="wk-k">{tr('Spent in the last 7 days', 'Gastado en los últimos 7 días')}</div>
      <div className="wk-tot num" data-testid="week-total"><Money cents={week.spendingCents} currency={currency} /></div>
      <div className="wk-pic" role="img" aria-label={tr(`Purchases by day. ${described}.`, `Compras por día. ${described}.`)}>
        <div className="wk-bars">
          {week.days.map((d) => (
            <div key={d.date} className={`wk-col ${d.date === week.to ? 'today' : ''}`}>
              {d.parts.length === 0 ? <i className="wk-none" /> : d.parts.map((p, i) => (
                <Bar key={p.categoryId ?? 'none'} on={d.parts.map((q) => q.cents).join() + week.max} style={{ ...(i === d.parts.length - 1 ? TOP : ROUND), height: `${(p.cents * 100) / week.max}%`, background: (p.categoryId && colors.get(p.categoryId)) || 'var(--c-text-tertiary)' }} />
              ))}
            </div>
          ))}
        </div>
        <div className="wk-days" aria-hidden>
          {week.days.map((d) => <span key={d.date} className={d.date === week.to ? 'today' : ''}>{formatWeekdayDate(d.date).slice(0, 1)}<b>{Number(d.date.slice(8))}</b></span>)}
        </div>
      </div>
      <p className="wk-note">{tr(`${top ? `Most on ${formatWeekdayDate(top.date)}: ${fmt(top.cents)}${top.categoryId && names.get(top.categoryId) ? `, mostly ${names.get(top.categoryId)}` : ''}. ` : 'Nothing bought in these days. '} Recorded spending only${week.refundsCents > 0 ? `; bars show purchases, ${fmt(week.refundsCents)} came back as refunds` : ''}.`, `${top ? `Lo más el ${formatWeekdayDate(top.date)}: ${fmt(top.cents)}${top.categoryId && names.get(top.categoryId) ? `, sobre todo ${names.get(top.categoryId)}` : ''}. ` : 'No se compró nada en estos días. '} Solo gasto registrado${week.refundsCents > 0 ? `; las barras muestran compras, ${fmt(week.refundsCents)} regresaron como reembolsos` : ''}.`)}</p>
    </div>
  );
}
