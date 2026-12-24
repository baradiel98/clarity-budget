import { tr } from '@clarity/shared';
import { TrendingDown, TrendingUp } from 'lucide-react';
import {
  SPENDING_INSUFFICIENT, SPENDING_INSUFFICIENT_TITLE, SPENDING_INTRO, SPENDING_MORE, SPENDING_NONE, SPENDING_NONE_TITLE, SPENDING_TITLE,
  INSIGHTS_LOADING, INSIGHTS_PAGE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_VIEW_TRANSACTIONS, spendingLine, type SpendingCard,
} from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useInsightStates, useSpendingView } from '../state/insights';
import { useUi } from '../state/ui';
import { Finding, StateActions } from './InsightControls';

/**
 * Phase 6D: changes in recorded spending, on the Insights screen (packages/insights `buildSpendingView`). Read-only:
 * nothing here changes a record, a budget or a schedule. Dismissing hides a change for this session only.
 */
export function SpendingInsights() {
  const v = useSpendingView();
  const states = useInsightStates();
  return (
    <section className="card spending" aria-labelledby="sp-h" data-testid="spending">
      <div className="card-head"><h2 className="card-title" id="sp-h">{SPENDING_TITLE}{v && v.cards.length > 0 ? <span className="muted"> · {v.cards.length}</span> : null}</h2></div>
      {v === null ? (
        <p className="t-callout muted" role="status" aria-busy="true" data-testid="spending-loading">{INSIGHTS_LOADING}</p>
      ) : (
        <>
          {v.state === 'insufficient_history' && <p className="insight-empty" data-testid="spending-insufficient">{SPENDING_INSUFFICIENT_TITLE}</p>}
          {v.state === 'none' && <p className="insight-empty" data-testid="spending-none">{SPENDING_NONE_TITLE}</p>}
          {v.state === 'ready' && v.cards.length === 0 && <p className="insight-empty" data-testid="spending-all-dismissed">{tr('All spending changes are dismissed for now.', 'Por ahora se descartaron todos los cambios de gasto.')}</p>}
          {v.cards.length > 0 && <div className="insight-list">{v.cards.map((c) => <Change key={c.id} c={c} />)}</div>}
          {v.moreCount > 0 && <p className="hint" data-testid="spending-more">{SPENDING_MORE(v.moreCount)}</p>}
          {v.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" onClick={() => void states.restore(v.dismissedKeys)} data-testid="spending-restore">{INSIGHTS_SHOW_DISMISSED(v.dismissedCount)}</button>}
          <details className="inline-more section-about" data-testid="spending-how">
            <summary>{INSIGHTS_PAGE.how}</summary>
            {v.state === 'none' && <p className="hint">{SPENDING_NONE}</p>}
            {v.state === 'insufficient_history' && <p className="hint">{SPENDING_INSUFFICIENT(v.monthsWithRecords)}</p>}
            {v.checked.length > 0 && <ul className="hint spending-checked" data-testid="spending-checked">{v.checked.map((c) => <li key={c}>{c}</li>)}</ul>}
            <p className="hint" data-testid="spending-intro">{SPENDING_INTRO}</p>
          </details>
        </>
      )}
    </section>
  );
}

function Change({ c }: { c: SpendingCard }) {
  const { navigate } = useRouter();
  const ui = useUi();
  const link = new URLSearchParams({ from: c.transactions.from, to: c.transactions.to, ...(c.transactions.category ? { category: c.transactions.category } : {}), ...(c.transactions.q ? { q: c.transactions.q } : {}) });
  return (
    <Finding id={`sp-${c.id}`} testId="spending-insight" icon={c.direction === 'up' ? <TrendingUp size={16} /> : <TrendingDown size={16} />} title={c.title} line={spendingLine(c)} c={c}
      badges={c.currencyNote && <span className="badge" data-testid="spending-currency">{c.currencyNote}</span>}
      main={<button className="btn btn-secondary btn-sm" data-testid="spending-transactions" onClick={() => navigate(`/transactions?${link.toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>}
      actions={<StateActions c={c} title={`${c.title} (${c.periodText})`} label={`${c.title}, ${c.periodText}`} prefix="spending" />}>
      <h4>{INSIGHTS_PAGE.compared}</h4>
      <p className="t-callout" data-testid="spending-sentence">{c.sentence}</p>
      <dl className="insight-facts spending-facts">
        <div><dt>{c.groupLabel}</dt><dd data-testid="spending-direction">{c.direction === 'up' ? tr('More than usual', 'Más de lo habitual') : tr('Less than usual', 'Menos de lo habitual')}</dd></div>
        <div><dt>{tr('Period', 'Periodo')}</dt><dd data-testid="spending-period">{c.periodText}</dd></div>
        <div><dt>{tr('Recorded', 'Registrado')}</dt><dd className="num" data-testid="spending-amount">{c.amountText}</dd></div>
        <div><dt>{tr('Usual (median)', 'Habitual (mediana)')}</dt><dd className="num" data-testid="spending-median">{c.medianText}</dd></div>
        <div><dt>{tr('Change', 'Cambio')}</dt><dd className="num" data-testid="spending-change">{c.changeText}</dd></div>
      </dl>
      <p className="hint" style={{ margin: '8px 0 4px' }} data-testid="spending-accounts">{c.accountsText}{c.skippedText ? ` ${c.skippedText}` : ''}</p>
      <p className="hint" style={{ margin: '8px 0 4px' }}>{tr('Recorded in the months compared (the usual amount is their median):', 'Registrado en los meses comparados (el monto habitual es su mediana):')}</p>
      <ul className="insight-evidence spending-history" aria-label={tr(`Months compared for ${c.title}`, `Meses comparados para ${c.title}`)} data-testid="spending-history">
        {c.history.map((h) => <li key={h.label}><span>{h.label}</span><span className="num">{h.amountText}</span></li>)}
      </ul>
      <p className="hint" style={{ margin: '10px 0 4px' }}>{tr(`${c.periodText}: ${c.evidence.length} transaction${c.evidence.length === 1 ? '' : 's'}`, `${c.periodText}: ${c.evidence.length} movimiento${c.evidence.length === 1 ? '' : 's'}`)}</p>
      <ul className="insight-evidence" aria-label={tr(`Transactions in ${c.periodText} for ${c.title}`, `Movimientos de ${c.periodText} para ${c.title}`)} data-testid="spending-evidence">
        {c.evidence.map((e) => (
          <li key={`${e.transactionId}:${e.amountText}`}>
            <button className="btn-link" onClick={(ev) => ui.openTx(e.transactionId, ev.currentTarget)} aria-label={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)}>{e.dateText}</button>
            <span className="muted">{e.label} · {e.accountName}</span>
            <span className="num">{e.amountText}</span>
          </li>
        ))}
      </ul>
    </Finding>
  );
}
