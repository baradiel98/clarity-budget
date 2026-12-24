import { ChevronDown, TrendingDown } from 'lucide-react';
import { LOW_CARD, LOW_SCHEDULED_SOURCE, LOW_NO_DROP, LOW_NOTHING, LOW_TITLE, type LowPointContributor, type LowPointView } from '@clarity/insights';
import { formatWeekdayDate, LEDGER_DAY_LABEL, tr } from '@clarity/shared';
import { useMemo, useState } from 'react';
import { useUi } from '../state/ui';
import { Unfold } from '../ui/Unfold';

/**
 * Phase 6C: what leads to the lowest point of Planning's forecast, for the scope Planning shows. Every figure is the daily
 * ledger's own (packages/insights `buildLowPointExplanation`); nothing is recalculated and nothing is stored.
 * Phase 10E: Planning computes the view once; the low point itself is the screen's statement, so the panel starts with
 * what leads to it.
 */
export function LowPointPanel({ v, scopeName, onDayDetails, fold = false }: { v: LowPointView; scopeName: string; onDayDetails: (date: string) => void; /** phones: closed until asked for, except on a projected shortfall */ fold?: boolean }) {
  const ui = useUi();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const canFold = fold && v.state === 'ready';
  const open = !canFold || (chosen ?? v.low!.shortfall);
  const byDay = useMemo(() => {
    const m = new Map<string, LowPointContributor[]>();
    for (const c of v.contributors) m.set(c.date, [...(m.get(c.date) ?? []), c]);
    return [...m];
  }, [v]);
  return (
    <section className="low-point" aria-labelledby="lp-h" data-testid="low-point">
      <div className="low-point-head">
        <span className="cat-icon" aria-hidden><TrendingDown size={16} /></span>
        <h3 className="t-headline" id="lp-h">
          {canFold ? (
            <button type="button" className="paid-toggle" aria-expanded={open} aria-controls="lp-body" onClick={() => setChosen(!open)} data-testid="low-point-toggle">
              <span>{LOW_TITLE}</span><ChevronDown size={16} className={`chev ${open ? 'open' : ''}`} aria-hidden />
            </button>
          ) : <>{LOW_TITLE} <span className="muted t-footnote">· {scopeName}</span></>}
        </h3>
      </div>
      <Unfold open={open}>{() => v.state !== 'ready' ? (
        <p className="t-callout muted" data-testid="low-point-empty">{v.state === 'card' ? LOW_CARD : v.state === 'nothing_scheduled' ? LOW_NOTHING(v.throughText, v.startText) : LOW_NO_DROP(v.throughText, v.startText)}</p>
      ) : (
        <div id="lp-body" className="low-point-body">
          <p className="t-footnote muted" data-testid="low-point-start">{tr(`Start of today: ${v.startText} · ${v.contributors.length} item${v.contributors.length === 1 ? '' : 's'} through ${v.low!.dateText}`, `Inicio de hoy: ${v.startText} · ${v.contributors.length} elemento${v.contributors.length === 1 ? '' : 's'} hasta el ${v.low!.dateText}`)}</p>
          {v.largest.map((l) => <p key={l} className="t-callout" data-testid="low-point-largest">{l}</p>)}
          <details className="insight-why">
            <summary>{tr(`Show the ${v.contributors.length} item${v.contributors.length === 1 ? '' : 's'} in date order`, `Mostrar ${v.contributors.length === 1 ? 'el elemento' : `los ${v.contributors.length} elementos`} por fecha`)}</summary>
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
                            <button className="btn-link t-footnote" onClick={(ev) => ui.openTx((c.source as { transactionId: string }).transactionId, ev.currentTarget)} aria-label={tr(`Open transaction: ${c.label}`, `Abrir movimiento: ${c.label}`)}>{tr('Open transaction', 'Abrir movimiento')}</button>
                          ) : c.source.kind === 'scheduled' ? (
                            <span className="t-footnote muted">{LOW_SCHEDULED_SOURCE(c.source.name, c.label, formatWeekdayDate(c.source.dueDate))}</span>
                          ) : null}
                          {c.notes.map((n) => <span key={n} className="t-footnote muted">{n}</span>)}
                          <span className="t-footnote muted low-point-after">{tr('Balance after', 'Saldo después')} <span className="num">{c.balanceAfterText}</span></span>
                        </span>
                        <span className={`num ${c.deltaCents > 0 ? 'pos' : ''}`}>{c.deltaText}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {v.notCounted.length > 0 && <p className="hint" data-testid="low-point-not-counted">{tr(`Listed but not counted before then: ${v.notCounted.map((x) => x.label).join(', ')}.`, `Se muestra pero no se cuenta antes de esa fecha: ${v.notCounted.map((x) => x.label).join(', ')}.`)}</p>}
          </details>
          {v.notes.map((n) => <p key={n} className="hint" data-testid="low-point-note">{n}</p>)}
        </div>
      )}</Unfold>
    </section>
  );
}
