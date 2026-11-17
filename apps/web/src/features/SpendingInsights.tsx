import { TrendingDown, TrendingUp } from 'lucide-react';
import {
  SPENDING_INSUFFICIENT, SPENDING_INSUFFICIENT_TITLE, SPENDING_INTRO, SPENDING_MORE, SPENDING_NONE, SPENDING_NONE_TITLE, SPENDING_TITLE,
  INSIGHTS_DISMISS_NOTE, INSIGHTS_LOADING, INSIGHTS_SHOW_DISMISSED, INSIGHTS_VIEW_TRANSACTIONS, type SpendingCard,
} from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useDismissals, useSpendingView } from '../state/insights';
import { useUi } from '../state/ui';
import { useToast } from '../ui/Toast';

/**
 * Phase 6D: changes in recorded spending, on the Insights screen (packages/insights `buildSpendingView`). Read-only:
 * nothing here changes a record, a budget or a schedule. Dismissing hides a change for this session only.
 */
export function SpendingInsights() {
  const v = useSpendingView();
  const dismissals = useDismissals();
  return (
    <section className="card spending" aria-labelledby="sp-h" data-testid="spending" style={{ marginTop: 16 }}>
      <div className="card-head"><h2 className="card-title" id="sp-h">{SPENDING_TITLE}{v && v.cards.length > 0 ? <span className="muted"> · {v.cards.length}</span> : null}</h2></div>
      <p className="hint" style={{ marginTop: -6 }} data-testid="spending-intro">{SPENDING_INTRO}</p>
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
          {v.cards.length === 0 && <p className="t-callout muted" data-testid="spending-all-dismissed">All spending changes are dismissed for now.</p>}
          <div className="insight-list">{v.cards.map((c) => <Change key={c.id} c={c} />)}</div>
          {v.moreCount > 0 && <p className="hint" data-testid="spending-more">{SPENDING_MORE(v.moreCount)}</p>}
          <details className="insight-why spending-how">
            <summary>What was compared</summary>
            <ul className="hint spending-checked" data-testid="spending-checked">{v.checked.map((c) => <li key={c}>{c}</li>)}</ul>
          </details>
          <p className="hint">{INSIGHTS_DISMISS_NOTE}</p>
          {v.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => dismissals.restoreMatching('spending:')} data-testid="spending-restore">{INSIGHTS_SHOW_DISMISSED(v.dismissedCount)}</button>}
        </>
      )}
    </section>
  );
}

function Change({ c }: { c: SpendingCard }) {
  const dismissals = useDismissals();
  const { navigate } = useRouter();
  const ui = useUi();
  const toast = useToast();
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
            <span className={`badge ${c.direction === 'up' ? 'warn' : 'accent'}`} data-testid="spending-direction">{c.direction === 'up' ? 'More than usual' : 'Less than usual'}</span>
            {c.currencyNote && <span className="badge" data-testid="spending-currency">{c.currencyNote}</span>}
          </div>
        </div>
      </div>
      <dl className="insight-facts spending-facts">
        <div><dt>Period</dt><dd data-testid="spending-period">{c.periodText}</dd></div>
        <div><dt>Recorded</dt><dd className="num" data-testid="spending-amount">{c.amountText}</dd></div>
        <div><dt>Usual (median)</dt><dd className="num" data-testid="spending-median">{c.medianText}</dd></div>
        <div><dt>Change</dt><dd className="num" data-testid="spending-change">{c.changeText}</dd></div>
      </dl>
      <p className="t-callout" data-testid="spending-sentence">{c.sentence}</p>
      <details className="insight-why">
        <summary>Months compared and transactions</summary>
        <p className="hint" style={{ margin: '8px 0 4px' }} data-testid="spending-accounts">{c.accountsText}{c.skippedText ? ` ${c.skippedText}` : ''}</p>
        <p className="hint" style={{ margin: '8px 0 4px' }}>Recorded in the months compared (the usual amount is their median):</p>
        <ul className="insight-evidence spending-history" aria-label={`Months compared for ${c.title}`} data-testid="spending-history">
          {c.history.map((h) => <li key={h.label}><span>{h.label}</span><span className="num">{h.amountText}</span></li>)}
        </ul>
        <p className="hint" style={{ margin: '10px 0 4px' }}>{c.periodText}: {c.evidence.length} transaction{c.evidence.length === 1 ? '' : 's'}</p>
        <ul className="insight-evidence" aria-label={`Transactions in ${c.periodText} for ${c.title}`} data-testid="spending-evidence">
          {c.evidence.map((e) => (
            <li key={`${e.transactionId}:${e.amountText}`}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`}>{e.dateText}</button>
              <span className="muted">{e.label} · {e.accountName}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="insight-actions">
        <button className="btn btn-secondary btn-sm" data-testid="spending-transactions" onClick={() => navigate(`/transactions?${link.toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>
        <button className="btn btn-ghost btn-sm" aria-label={`Dismiss spending change: ${c.title}, ${c.periodText}`} data-testid="spending-dismiss"
          onClick={() => { dismissals.dismiss(c.id); toast({ message: `${c.title} (${c.periodText}) dismissed for this session. Nothing was deleted or changed.` }); }}>Dismiss</button>
      </div>
    </article>
  );
}
