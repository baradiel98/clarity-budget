import { tr } from '@clarity/shared';
import { Copy, Repeat2, Store, TrendingUp } from 'lucide-react';
import {
  INSIGHTS_LOADING, INSIGHTS_PAGE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_VIEW_TRANSACTIONS, UNUSUAL_INSUFFICIENT, UNUSUAL_INSUFFICIENT_TITLE, UNUSUAL_INTRO,
  UNUSUAL_NONE, UNUSUAL_NONE_TITLE, UNUSUAL_TITLE, unusualLine, type UnusualCard,
} from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useInsightStates, useUnusualView } from '../state/insights';
import { useUi } from '../state/ui';
import { Finding, StateActions } from './InsightControls';

const ICON = { duplicate: Copy, large: TrendingUp, new_payee: Store, frequency: Repeat2 } as const;

/**
 * Phase 6E: unusual activity on the Insights screen (packages/insights `buildUnusualView`). Read-only and cautious:
 * it says what stands out from the recorded history, never that anything is wrong. Dismissing hides a finding for
 * this session only.
 */
export function UnusualInsights() {
  const v = useUnusualView();
  const states = useInsightStates();
  return (
    <section className="card spending" aria-labelledby="un-h" data-testid="unusual">
      <div className="card-head"><h2 className="card-title" id="un-h">{UNUSUAL_TITLE}{v && v.cards.length > 0 ? <span className="muted"> · {v.cards.length}</span> : null}</h2></div>
      {v === null ? (
        <p className="t-callout muted" role="status" aria-busy="true">{INSIGHTS_LOADING}</p>
      ) : (
        <>
          {v.state === 'insufficient_history' && <p className="insight-empty" data-testid="unusual-insufficient">{UNUSUAL_INSUFFICIENT_TITLE}</p>}
          {v.state === 'none' && <p className="insight-empty" data-testid="unusual-none">{UNUSUAL_NONE_TITLE}</p>}
          {v.state === 'ready' && v.cards.length === 0 && <p className="insight-empty" data-testid="unusual-all-dismissed">{tr('All unusual-activity findings are dismissed for now.', 'Por ahora se descartaron todos los hallazgos de actividad inusual.')}</p>}
          {v.cards.length > 0 && <div className="insight-list">{v.cards.map((c) => <Unusual key={c.id} c={c} />)}</div>}
          {v.moreCount > 0 && <p className="hint" data-testid="unusual-more">{tr(`${v.moreCount} more not listed.`, `${v.moreCount} más sin mostrar.`)}</p>}
          {v.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" onClick={() => void states.restore(v.dismissedKeys)} data-testid="unusual-restore">{INSIGHTS_SHOW_DISMISSED(v.dismissedCount)}</button>}
          <details className="inline-more section-about" data-testid="unusual-how">
            <summary>{INSIGHTS_PAGE.how}</summary>
            {v.state === 'none' && <p className="hint">{UNUSUAL_NONE}</p>}
            {v.state === 'insufficient_history' && <p className="hint">{UNUSUAL_INSUFFICIENT}</p>}
            <p className="hint" data-testid="unusual-intro">{UNUSUAL_INTRO}</p>
          </details>
        </>
      )}
    </section>
  );
}

function Unusual({ c }: { c: UnusualCard }) {
  const { navigate } = useRouter();
  const ui = useUi();
  const Icon = ICON[c.kind];
  const link = c.transactions ? new URLSearchParams({ from: c.transactions.from, to: c.transactions.to, ...(c.transactions.category ? { category: c.transactions.category } : {}), ...(c.transactions.q ? { q: c.transactions.q } : {}) }) : null;
  const view = link && <button className="btn btn-secondary btn-sm" data-testid="unusual-transactions" onClick={() => navigate(`/transactions?${link.toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>;
  return (
    <Finding id={`un-${c.id}`} testId="unusual-insight" icon={<Icon size={16} />} title={c.title} line={unusualLine(c)} c={c}
      badges={<>
        <span className="badge warn" data-testid="unusual-kind">{c.kindLabel}</span>
        {c.currencyNote && <span className="badge" data-testid="unusual-currency">{c.currencyNote}</span>}
      </>}
      main={c.transactionId ? <button className="btn btn-secondary btn-sm" data-testid="unusual-open" onClick={(ev) => ui.openTx(c.transactionId!, ev.currentTarget)}>{tr('Open transaction', 'Abrir movimiento')}</button> : view}
      actions={<>{c.transactionId && view}<StateActions c={c} title={`${c.title} (${c.kindLabel.toLowerCase()})`} label={`${c.kindLabel}, ${c.title}, ${c.dateText}`} prefix="unusual" /></>}>
      <h4>{INSIGHTS_PAGE.compared}</h4>
      <p className="t-callout" data-testid="unusual-reason">{c.reason}</p>
      <dl className="insight-facts spending-facts">
        <div><dt>{c.kind === 'frequency' ? tr('Month', 'Mes') : tr('Date', 'Fecha')}</dt><dd data-testid="unusual-date">{c.dateText}</dd></div>
        <div><dt>{c.kind === 'frequency' ? tr('Purchases', 'Compras') : tr('Amount', 'Monto')}</dt><dd className="num" data-testid="unusual-amount">{c.amountText}</dd></div>
      </dl>
      <p className="hint" style={{ margin: '8px 0 4px' }} data-testid="unusual-baseline">{c.baseline}</p>
      <ul className="insight-evidence" aria-label={tr(`Transactions for ${c.title}`, `Movimientos de ${c.title}`)} data-testid="unusual-evidence">
        {c.evidence.map((e) => (
          <li key={e.transactionId}>
            <button className="btn-link" onClick={(ev) => ui.openTx(e.transactionId, ev.currentTarget)} aria-label={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)}>{e.dateText}</button>
            <span className="muted">{e.label} · {e.accountName}{e.note ? ` · ${e.note}` : ''}</span>
            <span className="num">{e.amountText}</span>
          </li>
        ))}
      </ul>
    </Finding>
  );
}
