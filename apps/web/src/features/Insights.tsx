import { Lightbulb, Repeat } from 'lucide-react';
import {
  INSIGHTS_ALL_DISMISSED, INSIGHTS_ALL_DISMISSED_TITLE, INSIGHTS_ALREADY_SCHEDULED, INSIGHTS_BOUNDARY, INSIGHTS_DISMISS_NOTE, INSIGHTS_INSUFFICIENT,
  INSIGHTS_INSUFFICIENT_TITLE, INSIGHTS_INTRO, INSIGHTS_LIKELY_HINT, INSIGHTS_LIKELY_TITLE, INSIGHTS_LOADING, INSIGHTS_NONE, INSIGHTS_NONE_TITLE,
  INSIGHTS_POSSIBLE_HINT, INSIGHTS_POSSIBLE_TITLE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_TITLE, INSIGHTS_VIEW_TRANSACTIONS, type InsightCard,
} from '@clarity/insights';
import { TERMS } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useDismissals, useInsightsView } from '../state/insights';
import { useUi } from '../state/ui';
import { useToast } from '../ui/Toast';
import { SpendingInsights } from './SpendingInsights';
import { UnusualInsights } from './UnusualInsights';

/**
 * Phase 6B: repeated payments found in the recorded transactions (packages/insights). Read-only: nothing here changes a
 * record, the schedule or any figure. Dismissing hides an insight for this session only.
 */
export function Insights() {
  const view = useInsightsView();
  const dismissals = useDismissals();
  const { navigate } = useRouter();
  const ui = useUi();

  return (
    <div className="insights">
      <div className="page-head">
        <div>
          <h1>{INSIGHTS_TITLE}</h1>
          <div className="sub muted t-callout" data-testid="insights-intro">{INSIGHTS_INTRO}</div>
        </div>
      </div>
      <p className="hint insights-boundary" data-testid="insights-boundary">{INSIGHTS_BOUNDARY}</p>

      {view === null ? (
        <div className="card empty" role="status" aria-busy="true" data-testid="insights-loading"><div className="t-callout">{INSIGHTS_LOADING}</div></div>
      ) : view.state === 'insufficient_history' || view.state === 'none' ? (
        <div className="card empty" data-testid={view.state === 'none' ? 'insights-none' : 'insights-insufficient'}>
          <div className="ico"><Lightbulb size={24} /></div>
          <div className="t-headline">{view.state === 'none' ? INSIGHTS_NONE_TITLE : INSIGHTS_INSUFFICIENT_TITLE}</div>
          <div className="t-callout">{view.state === 'none' ? INSIGHTS_NONE : INSIGHTS_INSUFFICIENT}</div>
          {view.state === 'insufficient_history' && (
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}>{TERMS.addTransaction}</button>
              <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
            </div>
          )}
        </div>
      ) : view.state === 'all_dismissed' ? (
        <div className="card empty" data-testid="insights-all-dismissed">
          <div className="ico"><Lightbulb size={24} /></div>
          <div className="t-headline">{INSIGHTS_ALL_DISMISSED_TITLE}</div>
          <div className="t-callout">{INSIGHTS_ALL_DISMISSED}</div>
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={() => dismissals.restoreMatching('recurring:')} data-testid="insights-restore">{INSIGHTS_SHOW_DISMISSED(view.dismissedCount)}</button>
        </div>
      ) : (
        <div className="stack">
          {([['likely', INSIGHTS_LIKELY_TITLE, INSIGHTS_LIKELY_HINT, view.likely], ['possible', INSIGHTS_POSSIBLE_TITLE, INSIGHTS_POSSIBLE_HINT, view.possible]] as const).map(([key, title, hint, cards]) =>
            cards.length === 0 ? null : (
              <section key={key} className="card" aria-labelledby={`ins-${key}`} data-testid={`insights-${key}`}>
                <div className="card-head">
                  <h2 className="card-title" id={`ins-${key}`}>{title} <span className="muted">· {cards.length}</span></h2>
                </div>
                <p className="hint" style={{ marginTop: -6 }}>{hint}</p>
                <div className="insight-list">{cards.map((c) => <Insight key={c.id} c={c} />)}</div>
              </section>
            ),
          )}
          <p className="hint" data-testid="insights-dismiss-note">{INSIGHTS_DISMISS_NOTE}</p>
          {view.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => dismissals.restoreMatching('recurring:')} data-testid="insights-restore">{INSIGHTS_SHOW_DISMISSED(view.dismissedCount)}</button>}
        </div>
      )}
      {view && view.alreadyScheduledCount > 0 && <p className="hint" style={{ marginTop: 12 }} data-testid="insights-already-scheduled">{INSIGHTS_ALREADY_SCHEDULED(view.alreadyScheduledCount)}</p>}
      {/* Phase 6D: changes in recorded spending */}
      <SpendingInsights />
      {/* Phase 6E: unusual activity */}
      <UnusualInsights />
    </div>
  );
}

function Insight({ c }: { c: InsightCard }) {
  const dismissals = useDismissals();
  const { navigate } = useRouter();
  const ui = useUi();
  const toast = useToast();
  const hid = `ins-${c.id.replace(/[^a-z0-9]/gi, '-')}`;
  const dismiss = () => {
    dismissals.dismiss(c.id);
    toast({ message: `${c.payee} dismissed for this session. Nothing was deleted or changed.` });
  };
  return (
    <article className={`insight ${c.confidence}`} aria-labelledby={hid} data-testid="insight">
      <div className="insight-head">
        <span className="cat-icon" aria-hidden><Repeat size={16} /></span>
        <div className="insight-title">
          <h3 id={hid} className="t-headline">{c.payee}</h3>
          <div className="insight-badges">
            <span className="badge">{c.kindLabel}</span>
            <span className={`badge ${c.confidence === 'likely' ? 'accent' : 'est'}`} data-testid="insight-confidence">{c.confidenceLabel}</span>
            {c.currencyNote && <span className="badge" data-testid="insight-currency">{c.currencyNote}</span>}
          </div>
        </div>
      </div>
      <dl className="insight-facts">
        <div className="amt"><dt>Amount</dt><dd className="num" data-testid="insight-amount">{c.amountText}</dd></div>
        <div><dt>How often</dt><dd data-testid="insight-frequency">{c.frequency}</dd></div>
        <div><dt>Amount pattern</dt><dd>{c.amountKind}</dd></div>
        <div><dt>Last payment</dt><dd data-testid="insight-last">{c.lastPaidText}</dd></div>
        <div><dt>Payments seen</dt><dd data-testid="insight-count">{c.count}</dd></div>
      </dl>
      {c.scheduledNote && <p className="badge warn wrap insight-note" data-testid="insight-scheduled">{c.scheduledNote}</p>}
      {c.inactiveText && <p className="hint" data-testid="insight-inactive">{c.inactiveText}</p>}
      <details className="insight-why">
        <summary>Why Clarity found this</summary>
        <p className="t-callout" data-testid="insight-why">{c.why}</p>
        <ul className="insight-evidence" aria-label={`Payments to ${c.payee}`} data-testid="insight-evidence">
          {c.evidence.map((e) => (
            <li key={e.transactionId}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={`Open payment: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`}>{e.dateText}</button>
              <span className="muted">{e.accountName}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="insight-actions">
        <button className="btn btn-secondary btn-sm" data-testid="insight-transactions"
          onClick={() => navigate(`/transactions?${new URLSearchParams({ q: c.transactions.q, from: c.transactions.from, to: c.transactions.to }).toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>
        <button className="btn btn-ghost btn-sm" onClick={dismiss} aria-label={`Dismiss insight: ${c.payee}`} data-testid="insight-dismiss">Dismiss</button>
      </div>
    </article>
  );
}
