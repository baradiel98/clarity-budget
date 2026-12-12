import { Lightbulb, Repeat } from 'lucide-react';
import {
  INSIGHTS_ALL_DISMISSED, INSIGHTS_ALL_DISMISSED_TITLE, INSIGHTS_ALREADY_SCHEDULED, INSIGHTS_BOUNDARY, INSIGHTS_INSUFFICIENT,
  INSIGHTS_INSUFFICIENT_TITLE, INSIGHTS_INTRO, INSIGHTS_LIKELY_HINT, INSIGHTS_LIKELY_TITLE, INSIGHTS_LOADING, INSIGHTS_NONE, INSIGHTS_NONE_TITLE,
  INSIGHTS_POSSIBLE_HINT, INSIGHTS_POSSIBLE_TITLE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_TITLE, INSIGHTS_VIEW_TRANSACTIONS, SCHEDULE_PROPOSAL_UI, scheduleProposal, type InsightCard,
  type ScheduleProposal,
} from '@clarity/insights';
import { useState } from 'react';
import { useSession, useStore } from '../state/session';
import { useToast } from '../ui/Toast';
import { RecurringDialog } from './Planning';
import { TERMS, tr } from '@clarity/shared';
import { SPENDING_TITLE, UNUSUAL_TITLE } from '@clarity/insights';
import { useRouter } from '../lib/router';
import { useInsightStates, useInsightsView, useSpendingView, useUnusualView } from '../state/insights';
import { PageHero } from '../ui/PageHero';
import { ChangedNote, DismissNote, ReviewedBadge, StateActions } from './InsightControls';
import { useUi } from '../state/ui';
import { SpendingInsights } from './SpendingInsights';
import { UnusualInsights } from './UnusualInsights';

/**
 * Phase 6B: repeated payments found in the recorded transactions (packages/insights). Read-only: nothing here changes a
 * record, the schedule or any figure. Dismissing hides an insight for this session only.
 */
export function Insights() {
  const view = useInsightsView();
  const spending = useSpendingView();
  const unusual = useUnusualView();
  // Phase 10E: the statement counts what each section shows (dismissed findings are not counted)
  const counts = view && spending && unusual
    ? { repeated: view.likely.length + view.possible.length, spending: spending.cards.length, unusual: unusual.cards.length }
    : null;
  const states = useInsightStates();
  const { navigate } = useRouter();
  const ui = useUi();

  return (
    <div className="insights">
      <PageHero title={INSIGHTS_TITLE} label={tr('Insights summary', 'Resumen del análisis')}>
        {counts && (
          <div data-testid="insights-statement">
            <div className="hero-figure">
              <div className="k">{tr('Findings in your recorded transactions', 'Hallazgos en tus movimientos registrados')}</div>
              <div className="v num" data-testid="insights-total">{counts.repeated + counts.spending + counts.unusual || tr('None', 'Ninguno')}</div>
              <div className="hero-sub">{tr('Based only on what you have recorded or imported. A finding doesn’t mean anything is wrong.', 'Se basa solo en lo que registraste o importaste. Un hallazgo no significa que algo esté mal.')}</div>
            </div>
            {counts.repeated + counts.spending + counts.unusual > 0 && <div className="hero-figures">
              <div><div className="k">{tr('Repeated payments', 'Pagos repetidos')}</div><div className="v num" data-testid="insights-count-repeated">{counts.repeated}</div></div>
              <div><div className="k">{SPENDING_TITLE}</div><div className="v num" data-testid="insights-count-spending">{counts.spending}</div></div>
              <div><div className="k">{UNUSUAL_TITLE}</div><div className="v num" data-testid="insights-count-unusual">{counts.unusual}</div></div>
            </div>}
          </div>
        )}
      </PageHero>
      <details className="inline-more insights-about" data-testid="insights-about">
        <summary>{tr('How Insights works', 'Cómo funciona el análisis')}</summary>
        <p className="hint" data-testid="insights-intro">{INSIGHTS_INTRO}</p>
        <p className="hint insights-boundary" data-testid="insights-boundary">{INSIGHTS_BOUNDARY}</p>
      </details>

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
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={() => void states.restore(view.dismissedKeys)} data-testid="insights-restore">{INSIGHTS_SHOW_DISMISSED(view.dismissedCount)}</button>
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
          <DismissNote testId="insights-dismiss-note" />
          {view.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => void states.restore(view.dismissedKeys)} data-testid="insights-restore">{INSIGHTS_SHOW_DISMISSED(view.dismissedCount)}</button>}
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
  const { navigate } = useRouter();
  const ui = useUi();
  const { store } = useStore();
  const { today } = useSession();
  const toast = useToast();
  // Phase 8D: the proposal lives only in this card's state while the form is open (gone on close, lock or navigation)
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const addToPlanning = () => {
    const d = store.data;
    const p = scheduleProposal(c.id, { transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today });
    if (!p) { toast({ message: tr('These payments are no longer found as a repeated payment. Nothing was added.', 'Estos pagos ya no se detectan como un pago repetido. No se agregó nada.') }); return; }
    setProposal(p);
  };
  const hid = `ins-${c.id.replace(/[^a-z0-9]/gi, '-')}`;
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
            <ReviewedBadge c={c} />
          </div>
        </div>
      </div>
      <ChangedNote c={c} />
      <dl className="insight-facts">
        <div className="amt"><dt>{tr('Amount', 'Monto')}</dt><dd className="num" data-testid="insight-amount">{c.amountText}</dd></div>
        <div><dt>{tr('How often', 'Frecuencia')}</dt><dd data-testid="insight-frequency">{c.frequency}</dd></div>
        <div><dt>{tr('Amount pattern', 'Patrón del monto')}</dt><dd>{c.amountKind}</dd></div>
        <div><dt>{tr('Last payment', 'Último pago')}</dt><dd data-testid="insight-last">{c.lastPaidText}</dd></div>
        <div><dt>{tr('Payments seen', 'Pagos vistos')}</dt><dd data-testid="insight-count">{c.count}</dd></div>
      </dl>
      {c.scheduledNote && <p className="badge warn wrap insight-note" data-testid="insight-scheduled">{c.scheduledNote}</p>}
      {c.inactiveText && <p className="hint" data-testid="insight-inactive">{c.inactiveText}</p>}
      <details className="insight-why">
        <summary>{tr('Why Clarity found this', 'Por qué Clarity lo encontró')}</summary>
        <p className="t-callout" data-testid="insight-why">{c.why}</p>
        <ul className="insight-evidence" aria-label={tr(`Payments to ${c.payee}`, `Pagos a ${c.payee}`)} data-testid="insight-evidence">
          {c.evidence.map((e) => (
            <li key={e.transactionId}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={tr(`Open payment: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`, `Abrir pago: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`)}>{e.dateText}</button>
              <span className="muted">{e.accountName}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="insight-actions">
        <button className="btn btn-secondary btn-sm" data-testid="insight-transactions"
          onClick={() => navigate(`/transactions?${new URLSearchParams({ q: c.transactions.q, from: c.transactions.from, to: c.transactions.to }).toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>
        <button className="btn btn-secondary btn-sm" data-testid="insight-add-planning" onClick={addToPlanning} aria-label={`${SCHEDULE_PROPOSAL_UI.action}: ${c.payee}`}>{SCHEDULE_PROPOSAL_UI.action}</button>
        <StateActions c={c} title={c.payee} label={c.payee} prefix="insight" />
      </div>
      {proposal && (
        <RecurringDialog kind={proposal.kind} once={false} proposal={proposal}
          onClose={() => { setProposal(null); toast({ message: SCHEDULE_PROPOSAL_UI.cancelled }); }}
          onSaved={(name) => { setProposal(null); toast({ message: SCHEDULE_PROPOSAL_UI.saved(name) }); }} />
      )}
    </article>
  );
}
