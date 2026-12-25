import { REPORTS_UI, RING_SHOWN, RING_UI, ringColors, ringHit, ringParts, ringPick, type SpendingShare } from '@clarity/data';
import { formatCents, tr } from '@clarity/shared';
import { useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { Money } from './Money';
import { Arc, useLater } from './Sprung';

const R = 80;
const W = 26;
const GAP = 3;
const C = 2 * Math.PI * R;

/**
 * Phase 10J: "Where it went" (Budget). The month's recorded purchases by category as a ring, largest first, with the
 * month's spending in the centre; the list beside it says the same in words (the ring is decorative). Figures come from
 * `buildSpendingShare`; shares are of purchases, as on Reports. Phase 29 (owner: "does not look good"): even segments
 * with equal gaps, the five largest in a small coordinated palette, the rest as one grey part, one line per category.
 * Phase 35: a tap on a colour or a row puts that category in the centre; the same again, or the centre, brings the total back.
 * A mouse shows it on the way over. The choice stays on another tab or month where the category is there too.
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
  const later = useLater();
  const [kept, setKept] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { parts, rest } = ringParts(share.slices, share.purchasesCents);
  const pick = ringPick(share.slices, share.purchasesCents, over) ?? ringPick(share.slices, share.purchasesCents, kept);
  const choose = (key: string) => { setOver(null); setKept(key === 'centre' || key === kept ? null : key); };
  /** The piece under the pointer. The whole drawing listens, so a thin piece is as easy to reach as its row. */
  const under = (e: MouseEvent<HTMLElement>) => { const b = e.currentTarget.getBoundingClientRect(); return ringHit(parts, share.purchasesCents, (e.clientX - b.left) / (b.width / 2) - 1, (e.clientY - b.top) / (b.height / 2) - 1); };
  // only a mouse can be over something without choosing it
  const mouse = (set: () => void) => (e: PointerEvent) => { if (e.pointerType === 'mouse') set(); };
  const colors = ringColors(share.slices.map((s) => s.id), base);
  const gap = parts.length > 1 ? GAP : 0;
  const longest = Math.max(0, ...parts.map((p) => formatCents(p.cents, currency).length));
  const total = formatCents(share.spendingCents, currency).length;
  let offset = 0;
  const row = (s: SpendingShare['slices'][number], color: string) => {
    const key = s.id ?? 'none';
    return (
      <li key={key}>
        <button type="button" className="ring-row" data-testid={`ring-${key}`} aria-pressed={kept === key} data-on={pick?.key === key || undefined} onClick={() => choose(key)} onPointerEnter={mouse(() => setOver(key))}>
          <i className="ring-dot" style={{ background: color }} aria-hidden />
          <span className="ring-name">{s.name}</span>
          <span className="ring-pct num">{s.pct > 0 ? s.pct : '<1'}%<span className="sr-only"> {pctOf}</span></span>
          <span className="num ring-amt"><Money cents={s.cents} currency={currency} /></span>
        </button>
      </li>
    );
  };
  const top = share.slices.slice(0, parts.length - (rest ? 1 : 0));
  return (
    <div className="ring-card" data-testid="spending-ring" style={{ '--amt': `${longest * 8.8}px`, '--mid': `${Math.min(22, 250 / total)}px` } as CSSProperties} onPointerLeave={() => setOver(null)}>
      <div className="ring-wrap" data-testid="ring" onClick={(e) => { const k = under(e); if (k) choose(k); }} onPointerMove={(e) => { if (e.pointerType === 'mouse') { const k = under(e); setOver(k === 'centre' ? null : k); } }}>
        <svg viewBox="0 0 200 200" aria-hidden>
          {parts.map((s) => {
            const len = (s.cents / share.purchasesCents) * C;
            const el = <Arc key={s.key} className="ring-seg" cx="100" cy="100" r={R} stroke={s.rest ? 'var(--ring-rest)' : colors.get(s.id)} strokeWidth={W} len={Math.max(0.8, len - gap)} start={offset + gap / 2} round={C} fresh={later} transform="rotate(-90 100 100)" data-dim={(pick !== null && pick.part !== s.key) || undefined} />;
            offset += len;
            return el;
          })}
        </svg>
        {pick ? (
          <div className="ring-mid" key={pick.key} data-testid="ring-pick"><span className="ring-pick">{pick.name}</span><b className="num"><Money cents={pick.cents} currency={currency} /></b><span>{pick.pct > 0 ? pick.pct : '<1'}% {pctOf}</span></div>
        ) : (
          <div className="ring-mid" key="total"><b className="num" data-testid="ring-total"><Money cents={share.spendingCents} currency={currency} /></b><span>{centre ?? tr(`spent in ${monthName}`, `gastado en ${monthName}`)}</span></div>
        )}
      </div>
      <div className="ring-side">
        <ul className="ring-list">{top.map((s) => row(s, colors.get(s.id)!))}</ul>
        {rest && (
          <details className="ring-more">
            <summary data-on={pick?.key === 'rest' || undefined} onPointerEnter={mouse(() => setOver('rest'))}><i className="ring-dot" style={{ background: 'var(--ring-rest)' }} aria-hidden /><span className="ring-name">{RING_UI.more(rest.count)}</span><span className="ring-pct num">{rest.pct > 0 ? rest.pct : '<1'}%<span className="sr-only"> {pctOf}</span></span><span className="num ring-amt"><Money cents={rest.cents} currency={currency} /></span></summary>
            <ul className="ring-list">{share.slices.slice(RING_SHOWN).map((s) => row(s, 'var(--ring-rest)'))}</ul>
          </details>
        )}
        <p className="ring-note ring-hint">{RING_UI.hint}</p>
        <p className="ring-note">
          {note ?? <>{share.refundsCents > 0 ? `${REPORTS_UI.reconcile(formatCents(share.purchasesCents, currency), formatCents(share.refundsCents, currency), formatCents(share.spendingCents, currency))}. ` : ''}
          {tr('Recorded spending only, budgeted or not. Shares are of purchases.', 'Solo gasto registrado, con o sin presupuesto. Las proporciones son sobre las compras.')}</>}
        </p>
      </div>
    </div>
  );
}
