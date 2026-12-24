import { ChevronRight } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { WEEK_UI, weekDetail, type WeekBucket } from '@clarity/data';
import { formatCents, formatShortDate, tr } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useSession } from '../state/session';
import { useUi } from '../state/ui';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';

/** Phase 31: what made up a week of spending: the categories, adding up to its bar, and the largest purchases. */
export function WeekCard({ week }: { week: WeekBucket }) {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const ui = useUi();
  const cur = data.settings.baseCurrency;
  const d = useMemo(() => weekDetail(data, today, week), [data, today, week]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const max = Math.max(1, ...d.categories.map((c) => c.cents));
  const against = WEEK_UI.against(d, cur);
  let i = 0;
  const step = () => ({ '--i': i++ }) as CSSProperties; // each line comes in just after the one above it
  return (
    <div className="wkc" data-testid="week-card">
      {against && <p className="wkc-line num" style={step()} data-testid="week-against">{against}</p>}
      <ul className="wkc-cats" aria-label={tr('Spending by category', 'Gastos por categoría')}>
        {d.categories.map((c) => (
          <li key={c.id ?? 'none'} style={{ ...step(), '--cc': (c.id && colors.get(c.id)) || 'var(--c-text-tertiary)', '--w': Math.max(0, c.cents) / max } as CSSProperties} data-testid="week-category">
            <span className="wkc-ic" aria-hidden><CategoryIcon name={c.icon} size={15} /></span>
            <span className="wkc-name">{c.name}</span> <span className="num">{formatCents(c.cents, cur)}</span>
            <span className="wkc-track" aria-hidden><i /></span>
          </li>
        ))}
        {d.restCount > 0 && <li className="rest" style={step()} data-testid="week-rest"><span className="wkc-name">{WEEK_UI.rest(d.restCount)}</span> <span className="num">{formatCents(d.restCents, cur)}</span></li>}
      </ul>
      {d.refundsCents > 0 && <p className="hint" style={{ margin: 0, ...step() }}>{WEEK_UI.refunds(formatCents(d.refundsCents, cur))}</p>}
      {d.purchases.length > 0 && (
        <div className="wkc-buys" style={step()}>
          <h3>{WEEK_UI.largest}</h3>
          {d.purchases.map((t) => (
            <button key={t.id} type="button" onClick={(ev) => ui.openTx(t.id, ev.currentTarget)} data-testid="week-purchase">
              <span className="wkc-name">{t.merchant || tr('Expense', 'Gasto')} <small>{formatShortDate(t.date)}</small></span> <span className="num">{formatCents(-t.amountCents, cur)}</span><ChevronRight size={16} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <button type="button" className="btn-link wkc-all" style={step()} onClick={() => navigate(`/transactions?from=${d.from}&to=${d.to}`)}>{WEEK_UI.see}</button>
    </div>
  );
}
