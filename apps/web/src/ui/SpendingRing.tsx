import { REPORTS_UI, type SpendingShare } from '@clarity/data';
import { formatCents, tr } from '@clarity/shared';
import { CategoryIcon } from './icons';
import { Money } from './Money';

const R = 78;
const W = 22;
const C = 2 * Math.PI * R;
const SHOWN = 5;

/**
 * Phase 10J: "Where it went" (Budget). The month's recorded purchases by category as a ring, largest first, with the
 * month's spending in the centre; the list under it says the same in words (the ring is decorative). Figures come from
 * `buildSpendingShare`; shares are of purchases, as on Reports.
 */
export function SpendingRing({ share, colors, icons, currency, monthName, centre, pctOf = tr('of purchases', 'de las compras'), note }: {
  share: SpendingShare;
  colors: ReadonlyMap<string, string>;
  icons: ReadonlyMap<string, string>;
  currency: string;
  monthName: string;
  /** Phase 10M: the ring's tabs reuse it for Planned and Left: the centre's words, the share's words and the note. */
  centre?: string;
  pctOf?: string;
  note?: string;
}) {
  let offset = 0;
  const gap = share.slices.length > 1 ? 2.2 : 0;
  const color = (id: string | null) => (id && colors.get(id)) || 'var(--c-text-tertiary)';
  const row = (s: SpendingShare['slices'][number]) => (
    <li key={s.id ?? 'none'} className="ring-row" data-testid={`ring-${s.id ?? 'none'}`}>
      <span className="cat-icon cc" style={{ ['--cc' as string]: color(s.id) }} aria-hidden><CategoryIcon name={s.id ? icons.get(s.id) : 'tag'} size={16} /></span>
      <span className="grow">{s.name}<span className="ring-pct">{s.pct}% {pctOf}</span></span>
      <span className="num ring-amt"><Money cents={s.cents} currency={currency} /></span>
    </li>
  );
  return (
    <div className="ring-card" data-testid="spending-ring">
      <div className="ring-wrap">
        <svg width="200" height="200" viewBox="0 0 200 200" aria-hidden>
          <circle cx="100" cy="100" r={R} fill="none" stroke="var(--c-surface-pressed)" strokeWidth={W} />
          {share.slices.map((s) => {
            const len = (s.cents / share.purchasesCents) * C;
            const el = <circle key={s.id ?? 'none'} cx="100" cy="100" r={R} fill="none" stroke={color(s.id)} strokeWidth={W} strokeDasharray={`${Math.max(0.6, len - gap)} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 100 100)" />;
            offset += len;
            return el;
          })}
        </svg>
        <div className="ring-mid"><b className="num" data-testid="ring-total"><Money cents={share.spendingCents} currency={currency} /></b><span>{centre ?? tr(`spent in ${monthName}`, `gastado en ${monthName}`)}</span></div>
      </div>
      <ul className="ring-list">{share.slices.slice(0, SHOWN).map(row)}</ul>
      {share.slices.length > SHOWN && (
        <details className="ring-more">
          <summary>{tr(`${share.slices.length - SHOWN} more categor${share.slices.length - SHOWN === 1 ? 'y' : 'ies'}`, `${share.slices.length - SHOWN} categoría${share.slices.length - SHOWN === 1 ? '' : 's'} más`)}</summary>
          <ul className="ring-list">{share.slices.slice(SHOWN).map(row)}</ul>
        </details>
      )}
      <p className="ring-note">
        {note ?? <>{share.refundsCents > 0 ? `${REPORTS_UI.reconcile(formatCents(share.purchasesCents, currency), formatCents(share.refundsCents, currency), formatCents(share.spendingCents, currency))}. ` : ''}
        {tr('Recorded spending only, budgeted or not. Shares are of purchases.', 'Solo gasto registrado, con o sin presupuesto. Las proporciones son sobre las compras.')}</>}
      </p>
    </div>
  );
}
