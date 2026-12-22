import { REPORTS_UI, RING_SHOWN, ringColors, ringParts, type SpendingShare } from '@clarity/data';
import { formatCents, tr } from '@clarity/shared';
import { useState, type CSSProperties } from 'react';
import { Money } from './Money';

const R = 80;
const W = 26;
const GAP = 3;
const C = 2 * Math.PI * R;

/**
 * Phase 10J: "Where it went" (Budget). The month's recorded purchases by category as a ring, largest first, with the
 * month's spending in the centre; the list beside it says the same in words (the ring is decorative). Figures come from
 * `buildSpendingShare`; shares are of purchases, as on Reports. Phase 29 (owner: "does not look good"): even segments
 * with equal gaps, the five largest in a small coordinated palette, the rest as one grey part, one line per category.
 */
export function SpendingRing({ share, base, currency, monthName, centre, pctOf = tr('of purchases', 'de las compras'), note }: {
  share: SpendingShare;
  /** The Spent tab's categories, largest first: a category keeps its colour when another tab puts it in a different place. */
  base: readonly (string | null)[];
  currency: string;
  monthName: string;
  /** Phase 10M: the ring's tabs reuse it for Planned and Left: the centre's words, the share's words and the note. */
  centre?: string;
  pctOf?: string;
  note?: string;
}) {
  const [on, setOn] = useState<string | null>(null);
  const { parts, rest } = ringParts(share.slices, share.purchasesCents);
  const colors = ringColors(share.slices.map((s) => s.id), base);
  const gap = parts.length > 1 ? GAP : 0;
  const longest = Math.max(0, ...parts.map((p) => formatCents(p.cents, currency).length));
  const total = formatCents(share.spendingCents, currency).length;
  let offset = 0;
  const row = (s: SpendingShare['slices'][number], color: string, key: string, part = key) => (
    <li key={key} className="ring-row" data-testid={`ring-${s.id ?? 'none'}`} data-dim={(on !== null && on !== part) || undefined} onPointerEnter={() => setOn(part)}>
      <i className="ring-dot" style={{ background: color }} aria-hidden />
      <span className="ring-name">{s.name}</span>
      <span className="ring-pct num">{s.pct > 0 ? s.pct : '<1'}%<span className="sr-only"> {pctOf}</span></span>
      <span className="num ring-amt"><Money cents={s.cents} currency={currency} /></span>
    </li>
  );
  const top = share.slices.slice(0, parts.length - (rest ? 1 : 0));
  return (
    <div className="ring-card" data-testid="spending-ring" style={{ '--amt': `${longest * 8.8}px`, '--mid': `${Math.min(22, 250 / total)}px` } as CSSProperties} onPointerLeave={() => setOn(null)}>
      <div className="ring-wrap">
        <svg viewBox="0 0 200 200" aria-hidden>
          {parts.map((s) => {
            const len = (s.cents / share.purchasesCents) * C;
            const el = <circle key={s.key} className="ring-seg" cx="100" cy="100" r={R} fill="none" stroke={s.rest ? 'var(--ring-rest)' : colors.get(s.id)} strokeWidth={W} strokeDasharray={`${Math.max(0.8, len - gap)} ${C}`} strokeDashoffset={-(offset + gap / 2)} transform="rotate(-90 100 100)" data-dim={(on !== null && on !== s.key) || undefined} onPointerEnter={() => setOn(s.key)} />;
            offset += len;
            return el;
          })}
        </svg>
        <div className="ring-mid"><b className="num" data-testid="ring-total"><Money cents={share.spendingCents} currency={currency} /></b><span>{centre ?? tr(`spent in ${monthName}`, `gastado en ${monthName}`)}</span></div>
      </div>
      <div className="ring-side">
        <ul className="ring-list">{top.map((s) => row(s, colors.get(s.id)!, s.id ?? 'none'))}</ul>
        {rest && (
          <details className="ring-more" onPointerEnter={() => setOn('rest')}>
            <summary data-dim={(on !== null && on !== 'rest') || undefined}><i className="ring-dot" style={{ background: 'var(--ring-rest)' }} aria-hidden /><span className="ring-name">{tr(`${rest.count} more categories`, `${rest.count} categorías más`)}</span><span className="ring-pct num">{rest.pct > 0 ? rest.pct : '<1'}%<span className="sr-only"> {pctOf}</span></span><span className="num ring-amt"><Money cents={rest.cents} currency={currency} /></span></summary>
            <ul className="ring-list">{share.slices.slice(RING_SHOWN).map((s) => row(s, 'var(--ring-rest)', `rest:${s.id ?? 'none'}`, 'rest'))}</ul>
          </details>
        )}
        <p className="ring-note">
          {note ?? <>{share.refundsCents > 0 ? `${REPORTS_UI.reconcile(formatCents(share.purchasesCents, currency), formatCents(share.refundsCents, currency), formatCents(share.spendingCents, currency))}. ` : ''}
          {tr('Recorded spending only, budgeted or not. Shares are of purchases.', 'Solo gasto registrado, con o sin presupuesto. Las proporciones son sobre las compras.')}</>}
        </p>
      </div>
    </div>
  );
}
