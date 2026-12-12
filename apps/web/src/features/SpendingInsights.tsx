import { tr } from '@clarity/shared';
import { TrendingDown, TrendingUp } from 'lucide-react';
import {
  SPENDING_INSUFFICIENT, SPENDING_INSUFFICIENT_TITLE, SPENDING_INTRO, SPENDING_MORE, SPENDING_NONE, SPENDING_NONE_TITLE, SPENDING_TITLE,
  INSIGHTS_LOADING, INSIGHTS_SHOW_DISMISSED, INSIGHTS_VIEW_TRANSACTIONS, type SpendingCard,
} from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useInsightStates, useSpendingView } from '../state/insights';
import { useUi } from '../state/ui';
import { ChangedNote, DismissNote, ReviewedBadge, StateActions } from './InsightControls';

/**
 * Phase 6D: changes in recorded spending, on the Insights screen (packages/insights `buildSpendingView`). Read-only:
 * nothing here changes a record, a budget or a schedule. Dismissing hides a change for this session only.
 */
export function SpendingInsights() {
  const v = useSpendingView();
  const states = useInsightStates();
  return (
    <section className="card spending" aria-labelledby="sp-h" data-testid="spending" style={{ marginTop: 16 }}>
      <div className="card-head"><h2 className="card-title" id="sp-h">{SPENDING_TITLE}{v && v.cards.length > 0 ? <span className="muted"> · {v.cards.length}</span> : null}</h2></div>
      <details className="inline-more section-about"><summary>{tr('How this is compared', 'Cómo se compara')}</summary><p className="hint" data-testid="spending-intro">{SPENDING_INTRO}</p></details>
      {v === null ? (
        <p className="t-callout muted" role="status" aria-busy="true" data-testid="spending-loading">{INSIGHTS_LOADING}</p>
      ) : v.state === 'insufficient_history' ? (
        <div className="spending-empty" data-testid="spending-insufficient">
          <div className="t-headline">{SPENDING_INSUFFICIENT_TITLE}</div>
          <p className="t-callout muted">{SPENDING_INSUFFICIENT(v.monthsWithRecords)}</p>
        </div>
      ) : v.state === 'none' ? (
        <div className="spending-empty" data-testid="spending-none">
          <div className="t-headline">{SPENDING_NONE_TITLE}</div>
          <p className="t-callout muted">{SPENDING_NONE}</p>
          <ul className="hint spending-checked">{v.checked.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      ) : (
        <>
          {v.cards.length === 0 && <p className="t-callout muted" data-testid="spending-all-dismissed">{tr('All spending changes are dismissed for now.', 'Por ahora se descartaron todos los cambios de gasto.')}</p>}
          <div className="insight-list">{v.cards.map((c) => <Change key={c.id} c={c} />)}</div>
          {v.moreCount > 0 && <p className="hint" data-testid="spending-more">{SPENDING_MORE(v.moreCount)}</p>}
          <details className="insight-why spending-how">
            <summary>{tr('What was compared', 'Qué se comparó')}</summary>
            <ul className="hint spending-checked" data-testid="spending-checked">{v.checked.map((c) => <li key={c}>{c}</li>)}</ul>
          </details>
          <DismissNote />
          {v.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => void states.restore(v.dismissedKeys)} data-testid="spending-restore">{INSIGHTS_SHOW_DISMISSED(v.dismissedCount)}</button>}
        </>
      )}
    </section>
  );
}

function Change({ c }: { c: SpendingCard }) {
  const { navigate } = useRouter();
  const ui = useUi();
  const hid = `sp-${c.id.replace(/[^a-z0-9]/gi, '-')}`;
  const link = new URLSearchParams({ from: c.transactions.from, to: c.transactions.to, ...(c.transactions.category ? { category: c.transactions.category } : {}), ...(c.transactions.q ? { q: c.transactions.q } : {}) });
  return (
    <article className="insight" aria-labelledby={hid} data-testid="spending-insight">
      <div className="insight-head">
        <span className="cat-icon" aria-hidden>{c.direction === 'up' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}</span>
        <div className="insight-title">
          <h3 id={hid} className="t-headline">{c.title}</h3>
          <div className="insight-badges">
            <span className="badge">{c.groupLabel}</span>
            <span className={`badge ${c.direction === 'up' ? 'warn' : 'accent'}`} data-testid="spending-direction">{c.direction === 'up' ? tr('More than usual', 'Más de lo habitual') : tr('Less than usual', 'Menos de lo habitual')}</span>
            {c.currencyNote && <span className="badge" data-testid="spending-currency">{c.currencyNote}</span>}
            <ReviewedBadge c={c} />
          </div>
        </div>
      </div>
      <ChangedNote c={c} />
      <dl className="insight-facts spending-facts">
        <div><dt>{tr('Period', 'Periodo')}</dt><dd data-testid="spending-period">{c.periodText}</dd></div>
        <div><dt>{tr('Recorded', 'Registrado')}</dt><dd className="num" data-testid="spending-amount">{c.amountText}</dd></div>
        <div><dt>{tr('Usual (median)', 'Habitual (mediana)')}</dt><dd className="num" data-testid="spending-median">{c.medianText}</dd></div>
        <div><dt>{tr('Change', 'Cambio')}</dt><dd className="num" data-testid="spending-change">{c.changeText}</dd></div>
      </dl>
      <p className="t-callout" data-testid="spending-sentence">{c.sentence}</p>
      <details className="insight-why">
        <summary>{tr('Months compared and transactions', 'Meses comparados y movimientos')}</summary>
        <p className="hint" style={{ margin: '8px 0 4px' }} data-testid="spending-accounts">{c.accountsText}{c.skippedText ? ` ${c.skippedText}` : ''}</p>
        <p className="hint" style={{ margin: '8px 0 4px' }}>{tr('Recorded in the months compared (the usual amount is their median):', 'Registrado en los meses comparados (el monto habitual es su mediana):')}</p>
        <ul className="insight-evidence spending-history" aria-label={tr(`Months compared for ${c.title}`, `Meses comparados para ${c.title}`)} data-testid="spending-history">
          {c.history.map((h) => <li key={h.label}><span>{h.label}</span><span className="num">{h.amountText}</span></li>)}
        </ul>
        <p className="hint" style={{ margin: '10px 0 4px' }}>{tr(`${c.periodText}: ${c.evidence.length} transaction${c.evidence.length === 1 ? '' : 's'}`, `${c.periodText}: ${c.evidence.length} movimiento${c.evidence.length === 1 ? '' : 's'}`)}</p>
        <ul className="insight-evidence" aria-label={tr(`Transactions in ${c.periodText} for ${c.title}`, `Movimientos de ${c.periodText} para ${c.title}`)} data-testid="spending-evidence">
          {c.evidence.map((e) => (
            <li key={`${e.transactionId}:${e.amountText}`}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)}>{e.dateText}</button>
              <span className="muted">{e.label} · {e.accountName}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="insight-actions">
        <button className="btn btn-secondary btn-sm" data-testid="spending-transactions" onClick={() => navigate(`/transactions?${link.toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>
        <StateActions c={c} title={`${c.title} (${c.periodText})`} label={`${c.title}, ${c.periodText}`} prefix="spending" />
      </div>
    </article>
  );
}
