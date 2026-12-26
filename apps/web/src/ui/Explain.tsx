import type { ExplanationView } from '@clarity/data';
import { formatShortDate, tr } from '@clarity/shared';
import { LEDGER_BALANCE_AFTER, TERMS } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { Dialog } from './Dialog';
import { Money } from './Money';

/** "Why this number?" — renders the engine's own line items, never recomputes. */
export function ExplainDialog({ ex, currency, onClose }: { ex: ExplanationView; currency: string; onClose: () => void }) {
  const { navigate } = useRouter();
  const hasRunning = ex.lines.some((l) => l.balanceAfterCents !== undefined);
  return (
    <Dialog title={hasRunning ? ex.title : `${TERMS.whyThisNumber} · ${ex.title}`} onClose={onClose} variant="drawer" labelId="explain-title">
      {ex.notice && <div className="callout" role="note" data-testid="explain-notice" style={{ marginBottom: 12 }}>{ex.notice}</div>}
      <p className="t-callout muted" style={{ margin: 0 }}>{ex.summary}</p>
      <div className="explain-lines">
        {ex.lines.map((l, i) => (
          <div key={i} className={`explain-line ${l.kind}`}>
            <div>
              <div>{l.label}</div>
              {(l.date || l.note) && (
                <div className="note">
                  {l.date ? formatShortDate(l.date) : ''}
                  {l.date && l.note ? ' · ' : ''}
                  {l.note}
                </div>
              )}
            </div>
            <div className="num">
              {l.cents !== undefined ? <Money cents={l.cents} currency={currency} sign={l.kind === 'in' || l.kind === 'out' || l.kind === 'reserve' ? 'always' : 'auto'} /> : ''}
              {l.balanceAfterCents !== undefined && (
                <div className="note" data-testid="balance-after"><span className="sr-only">{LEDGER_BALANCE_AFTER}: </span><Money cents={l.balanceAfterCents} currency={currency} /></div>
              )}
            </div>
          </div>
        ))}
      </div>
      {/* Visual V5: a way to the records behind a figure (presentation only) */}
      {ex.link && <p style={{ margin: '12px 0 0' }}><button type="button" className="btn btn-secondary btn-sm" data-testid="explain-link" onClick={() => { onClose(); navigate(`/${ex.link!.to}`); }}>{ex.link.label}</button></p>}
      <h3 className="t-headline" style={{ marginTop: 24 }}>{tr('Assumptions', 'Supuestos')}</h3>
      <ul className="assumptions">
        {ex.assumptions.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </Dialog>
  );
}
