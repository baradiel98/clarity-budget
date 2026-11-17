import { TrendingDown } from 'lucide-react';
import { buildLowPointExplanation, LOW_CARD, LOW_SCHEDULED_SOURCE, LOW_NO_DROP, LOW_NOTHING, LOW_SOURCE, LOW_TITLE, type LowPointContributor } from '@clarity/insights';
import type { DailyLedger } from '@clarity/engine';
import { formatWeekdayDate, LEDGER_DAY_LABEL } from '@clarity/shared';
import { useMemo } from 'react';
import { useUi } from '../state/ui';

/**
 * Phase 6C: what leads to the lowest point of Planning's forecast, for the scope Planning shows. Every figure is the daily
 * ledger's own (packages/insights `buildLowPointExplanation`); nothing is recalculated and nothing is stored.
 */
export function LowPointPanel({ ledger, scopeName, onDayDetails }: { ledger: DailyLedger; scopeName: string; onDayDetails: (date: string) => void }) {
  const v = useMemo(() => buildLowPointExplanation(ledger, scopeName), [ledger, scopeName]);
  const ui = useUi();
  const byDay = useMemo(() => {
    const m = new Map<string, LowPointContributor[]>();
    for (const c of v.contributors) m.set(c.date, [...(m.get(c.date) ?? []), c]);
    return [...m];
  }, [v]);
  return (
    <section className="low-point" aria-labelledby="lp-h" data-testid="low-point">
      <div className="low-point-head">
        <span className="cat-icon" aria-hidden><TrendingDown size={16} /></span>
        <div style={{ minWidth: 0 }}>
          <h3 className="t-headline" id="lp-h">{LOW_TITLE} <span className="muted t-footnote">· {scopeName}</span></h3>
          <p className="hint" style={{ margin: 0 }}>{LOW_SOURCE}</p>
        </div>
      </div>
      {v.state !== 'ready' ? (
        <p className="t-callout muted" data-testid="low-point-empty">{v.state === 'card' ? LOW_CARD : v.state === 'nothing_scheduled' ? LOW_NOTHING(v.throughText, v.startText) : LOW_NO_DROP(v.throughText, v.startText)}</p>
      ) : (
        <>
          <p className={`low-point-headline ${v.low!.shortfall ? 'neg' : ''}`} data-testid="low-point-headline">{v.low!.headline}</p>
          <p className="t-footnote muted" data-testid="low-point-start">Start of today: {v.startText} · {v.contributors.length} item{v.contributors.length === 1 ? '' : 's'} through {v.low!.dateText}</p>
          {v.largest.map((l) => <p key={l} className="t-callout" data-testid="low-point-largest">{l}</p>)}
          <details className="insight-why">
            <summary>Show the {v.contributors.length} item{v.contributors.length === 1 ? '' : 's'} in date order</summary>
            <ol className="low-point-days" data-testid="low-point-items">
              {byDay.map(([date, items]) => (
                <li key={date}>
                  <button className="btn-link low-point-date" onClick={() => onDayDetails(date)} aria-label={LEDGER_DAY_LABEL(formatWeekdayDate(date), scopeName)}>{formatWeekdayDate(date)}</button>
                  <ul>
                    {items.map((c) => (
                      <li key={c.key} className="low-point-item" data-testid="low-point-item">
                        <span className="low-point-label">
                          <span>{c.label}</span>
                          <span className={`badge ${c.estimated ? 'est' : ''}`}>{c.basisLabel}</span>
                          {c.source.kind === 'transaction' ? (
                            <button className="btn-link t-footnote" onClick={() => ui.openAdd({ editId: (c.source as { transactionId: string }).transactionId })} aria-label={`Open transaction: ${c.label}`}>Open transaction</button>
                          ) : c.source.kind === 'scheduled' ? (
                            <span className="t-footnote muted">{LOW_SCHEDULED_SOURCE(c.source.name, c.label, formatWeekdayDate(c.source.dueDate))}</span>
                          ) : null}
                          {c.notes.map((n) => <span key={n} className="t-footnote muted">{n}</span>)}
                          <span className="t-footnote muted low-point-after">Balance after <span className="num">{c.balanceAfterText}</span></span>
                        </span>
                        <span className={`num ${c.deltaCents > 0 ? 'pos' : ''}`}>{c.deltaText}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {v.notCounted.length > 0 && <p className="hint" data-testid="low-point-not-counted">Listed but not counted before then: {v.notCounted.map((x) => x.label).join(', ')}.</p>}
          </details>
          {v.notes.map((n) => <p key={n} className="hint" data-testid="low-point-note">{n}</p>)}
        </>
      )}
    </section>
  );
}
