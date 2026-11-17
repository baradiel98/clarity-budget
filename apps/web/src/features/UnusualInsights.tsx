import { Copy, Repeat2, Store, TrendingUp } from 'lucide-react';
import {
  INSIGHTS_DISMISS_NOTE, INSIGHTS_LOADING, INSIGHTS_SHOW_DISMISSED, INSIGHTS_VIEW_TRANSACTIONS, UNUSUAL_INSUFFICIENT, UNUSUAL_INSUFFICIENT_TITLE, UNUSUAL_INTRO,
  UNUSUAL_NONE, UNUSUAL_NONE_TITLE, UNUSUAL_TITLE, type UnusualCard,
} from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useDismissals, useUnusualView } from '../state/insights';
import { useUi } from '../state/ui';
import { useToast } from '../ui/Toast';

const ICON = { duplicate: Copy, large: TrendingUp, new_payee: Store, frequency: Repeat2 } as const;

/**
 * Phase 6E: unusual activity on the Insights screen (packages/insights `buildUnusualView`). Read-only and cautious:
 * it says what stands out from the recorded history, never that anything is wrong. Dismissing hides a finding for
 * this session only.
 */
export function UnusualInsights() {
  const v = useUnusualView();
  const dismissals = useDismissals();
  return (
    <section className="card spending" aria-labelledby="un-h" data-testid="unusual" style={{ marginTop: 16 }}>
      <div className="card-head"><h2 className="card-title" id="un-h">{UNUSUAL_TITLE}{v && v.cards.length > 0 ? <span className="muted"> · {v.cards.length}</span> : null}</h2></div>
      <p className="hint" style={{ marginTop: -6 }} data-testid="unusual-intro">{UNUSUAL_INTRO}</p>
      {v === null ? (
        <p className="t-callout muted" role="status" aria-busy="true">{INSIGHTS_LOADING}</p>
      ) : v.state === 'insufficient_history' ? (
        <div className="spending-empty" data-testid="unusual-insufficient">
          <div className="t-headline">{UNUSUAL_INSUFFICIENT_TITLE}</div>
          <p className="t-callout muted">{UNUSUAL_INSUFFICIENT}</p>
        </div>
      ) : v.state === 'none' ? (
        <div className="spending-empty" data-testid="unusual-none">
          <div className="t-headline">{UNUSUAL_NONE_TITLE}</div>
          <p className="t-callout muted">{UNUSUAL_NONE}</p>
        </div>
      ) : (
        <>
          {v.cards.length === 0 && <p className="t-callout muted" data-testid="unusual-all-dismissed">All unusual-activity findings are dismissed for now.</p>}
          <div className="insight-list">{v.cards.map((c) => <Finding key={c.id} c={c} />)}</div>
          {v.moreCount > 0 && <p className="hint" data-testid="unusual-more">{v.moreCount} more not listed.</p>}
          <p className="hint">{INSIGHTS_DISMISS_NOTE}</p>
          {v.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => dismissals.restoreMatching('unusual:')} data-testid="unusual-restore">{INSIGHTS_SHOW_DISMISSED(v.dismissedCount)}</button>}
        </>
      )}
    </section>
  );
}

function Finding({ c }: { c: UnusualCard }) {
  const dismissals = useDismissals();
  const { navigate } = useRouter();
  const ui = useUi();
  const toast = useToast();
  const Icon = ICON[c.kind];
  const hid = `un-${c.id.replace(/[^a-z0-9]/gi, '-')}`;
  const link = c.transactions ? new URLSearchParams({ from: c.transactions.from, to: c.transactions.to, ...(c.transactions.category ? { category: c.transactions.category } : {}), ...(c.transactions.q ? { q: c.transactions.q } : {}) }) : null;
  return (
    <article className="insight" aria-labelledby={hid} data-testid="unusual-insight">
      <div className="insight-head">
        <span className="cat-icon" aria-hidden><Icon size={16} /></span>
        <div className="insight-title">
          <h3 id={hid} className="t-headline">{c.title}</h3>
          <div className="insight-badges">
            <span className="badge warn" data-testid="unusual-kind">{c.kindLabel}</span>
            {c.currencyNote && <span className="badge" data-testid="unusual-currency">{c.currencyNote}</span>}
          </div>
        </div>
      </div>
      <dl className="insight-facts spending-facts">
        <div><dt>{c.kind === 'frequency' ? 'Month' : 'Date'}</dt><dd data-testid="unusual-date">{c.dateText}</dd></div>
        <div><dt>{c.kind === 'frequency' ? 'Purchases' : 'Amount'}</dt><dd className="num" data-testid="unusual-amount">{c.amountText}</dd></div>
      </dl>
      <p className="t-callout" data-testid="unusual-reason">{c.reason}</p>
      <details className="insight-why">
        <summary>What it was compared with</summary>
        <p className="hint" style={{ margin: '8px 0 4px' }} data-testid="unusual-baseline">{c.baseline}</p>
        <ul className="insight-evidence" aria-label={`Transactions for ${c.title}`} data-testid="unusual-evidence">
          {c.evidence.map((e) => (
            <li key={e.transactionId}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`}>{e.dateText}</button>
              <span className="muted">{e.label} · {e.accountName}{e.note ? ` · ${e.note}` : ''}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="insight-actions">
        {c.transactionId && <button className="btn btn-secondary btn-sm" data-testid="unusual-open" onClick={() => ui.openAdd({ editId: c.transactionId! })}>Open transaction</button>}
        {link && <button className="btn btn-ghost btn-sm" data-testid="unusual-transactions" onClick={() => navigate(`/transactions?${link.toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>}
        <button className="btn btn-ghost btn-sm" aria-label={`Dismiss: ${c.kindLabel}, ${c.title}, ${c.dateText}`} data-testid="unusual-dismiss"
          onClick={() => { dismissals.dismiss(c.id); toast({ message: `${c.title} (${c.kindLabel.toLowerCase()}) dismissed for this session. Nothing was deleted or changed.` }); }}>Dismiss</button>
      </div>
    </article>
  );
}
