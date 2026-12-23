import { Repeat } from 'lucide-react';
import {
  INSIGHTS_ALL_DISMISSED, INSIGHTS_ALL_DISMISSED_TITLE, INSIGHTS_ALREADY_SCHEDULED, INSIGHTS_BOUNDARY, INSIGHTS_INSUFFICIENT,
  INSIGHTS_INSUFFICIENT_TITLE, INSIGHTS_INTRO, INSIGHTS_LIKELY_HINT, INSIGHTS_LIKELY_TITLE, INSIGHTS_LOADING, INSIGHTS_NONE, INSIGHTS_PAGE,
  INSIGHTS_POSSIBLE_HINT, INSIGHTS_POSSIBLE_TITLE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_TITLE, INSIGHTS_VIEW_TRANSACTIONS, SCHEDULE_PROPOSAL_UI, repeatedLine, scheduleProposal, type InsightCard,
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
import { DismissNote, Finding, StateActions } from './InsightControls';
import { useUi } from '../state/ui';
import { SpendingInsights } from './SpendingInsights';
import { UnusualInsights } from './UnusualInsights';
import { GlassFace } from '../ui/Glass';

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

  const total = counts ? counts.repeated + counts.spending + counts.unusual : 0;

  return (
    <div className="insights">
      <PageHero title={INSIGHTS_TITLE} label={tr('Insights summary', 'Resumen del análisis')}>
        {counts && (
          <div data-testid="insights-statement" className={total === 0 ? 'insights-quiet' : undefined}>
            <div className="hero-figure">
              {total > 0 && <div className="k">{tr('Findings in your recorded transactions', 'Hallazgos en tus movimientos registrados')}</div>}
              <div className={total > 0 ? 'v num' : 't-headline'} data-testid="insights-total">{total || INSIGHTS_PAGE.none}</div>
              <div className="hero-sub">{INSIGHTS_PAGE.basis}</div>
            </div>
            {total > 0 && <div className="hero-figures">
              <div><div className="k">{INSIGHTS_PAGE.repeated}</div><div className="v num" data-testid="insights-count-repeated">{counts.repeated}</div></div>
              <div><div className="k">{SPENDING_TITLE}</div><div className="v num" data-testid="insights-count-spending">{counts.spending}</div></div>
              <div><div className="k">{UNUSUAL_TITLE}</div><div className="v num" data-testid="insights-count-unusual">{counts.unusual}</div></div>
            </div>}
          </div>
        )}
      </PageHero>

      <section className="card" aria-labelledby="rp-h" data-testid="repeated">
        <div className="card-head"><h2 className="card-title" id="rp-h">{INSIGHTS_PAGE.repeated}{counts && counts.repeated > 0 ? <span className="muted"> · {counts.repeated}</span> : null}</h2></div>
        {view === null ? (
          <p className="t-callout muted" role="status" aria-busy="true" data-testid="insights-loading">{INSIGHTS_LOADING}</p>
        ) : view.state === 'none' ? (
          <p className="insight-empty" data-testid="insights-none">{INSIGHTS_PAGE.noRepeated(view)}</p>
        ) : view.state === 'insufficient_history' ? (
          <div className="insight-empty" data-testid="insights-insufficient">
            <p>{INSIGHTS_INSUFFICIENT_TITLE}</p>
            <div className="insight-actions">
              <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}><GlassFace />{TERMS.addTransaction}</button>
              <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
            </div>
          </div>
        ) : view.state === 'all_dismissed' ? (
          <div className="insight-empty" data-testid="insights-all-dismissed"><p>{INSIGHTS_ALL_DISMISSED_TITLE}</p><p className="hint">{INSIGHTS_ALL_DISMISSED}</p></div>
        ) : (
          <>
            {([['likely', view.likely], ['possible', view.possible]] as const).map(([key, cards]) => cards.length > 0 && <div key={key} className="insight-list" data-testid={`insights-${key}`}>{cards.map((c) => <Insight key={c.id} c={c} />)}</div>)}
          </>
        )}
        {view && view.dismissedCount > 0 && <button className="btn btn-ghost btn-sm" onClick={() => void states.restore(view.dismissedKeys)} data-testid="insights-restore">{INSIGHTS_SHOW_DISMISSED(view.dismissedCount)}</button>}
        {view && (
          <details className="inline-more section-about" data-testid="insights-how">
            <summary>{INSIGHTS_PAGE.how}</summary>
            {view.state === 'none' && <p className="hint">{INSIGHTS_NONE}</p>}
            {view.state === 'insufficient_history' && <p className="hint">{INSIGHTS_INSUFFICIENT}</p>}
            {view.state === 'ready' && <><p className="hint"><b>{INSIGHTS_LIKELY_TITLE}:</b> {INSIGHTS_LIKELY_HINT}</p><p className="hint"><b>{INSIGHTS_POSSIBLE_TITLE}:</b> {INSIGHTS_POSSIBLE_HINT}</p></>}
            {view.alreadyScheduledCount > 0 && <p className="hint" data-testid="insights-already-scheduled">{INSIGHTS_ALREADY_SCHEDULED(view.alreadyScheduledCount)}</p>}
          </details>
        )}
      </section>
      {/* Phase 6D: changes in recorded spending */}
      <SpendingInsights />
      {/* Phase 6E: unusual activity */}
      <UnusualInsights />
      {total > 0 && <DismissNote testId="insights-dismiss-note" />}
      <details className="inline-more insights-about" data-testid="insights-about">
        <summary>{tr('How Insights works', 'Cómo funciona el análisis')}</summary>
        <p className="hint" data-testid="insights-intro">{INSIGHTS_INTRO}</p>
        <p className="hint" data-testid="insights-boundary">{INSIGHTS_BOUNDARY}</p>
      </details>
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
  return (
    <>
      <Finding id={`ins-${c.id}`} testId="insight" className={c.confidence} icon={<Repeat size={16} />} title={c.payee} line={repeatedLine(c)} c={c}
        badges={<>
          <span className={`badge ${c.confidence === 'likely' ? 'accent' : 'est'}`} data-testid="insight-confidence">{c.confidenceLabel}</span>
          {c.currencyNote && <span className="badge" data-testid="insight-currency">{c.currencyNote}</span>}
        </>}
        notes={<>
          {c.scheduledNote && <p className="badge warn wrap insight-note" data-testid="insight-scheduled">{c.scheduledNote}</p>}
          {c.inactiveText && <p className="hint" data-testid="insight-inactive">{c.inactiveText}</p>}
        </>}
        main={<button className="btn btn-secondary btn-sm" data-testid="insight-add-planning" onClick={addToPlanning} aria-label={`${SCHEDULE_PROPOSAL_UI.action}: ${c.payee}`}>{SCHEDULE_PROPOSAL_UI.action}</button>}
        actions={<>
          <button className="btn btn-secondary btn-sm" data-testid="insight-transactions"
            onClick={() => navigate(`/transactions?${new URLSearchParams({ q: c.transactions.q, from: c.transactions.from, to: c.transactions.to }).toString()}`)}>{INSIGHTS_VIEW_TRANSACTIONS}</button>
          <StateActions c={c} title={c.payee} label={c.payee} prefix="insight" />
        </>}>
        <h4>{tr('Why Clarity found this', 'Por qué Clarity lo encontró')}</h4>
        <p className="t-callout" data-testid="insight-why">{c.why}</p>
        <dl className="insight-facts">
          <div className="amt"><dt>{tr('Amount', 'Monto')}</dt><dd className="num" data-testid="insight-amount">{c.amountText}</dd></div>
          <div><dt>{tr('How often', 'Frecuencia')}</dt><dd data-testid="insight-frequency">{c.frequency}</dd></div>
          <div><dt>{tr('Amount pattern', 'Patrón del monto')}</dt><dd>{c.amountKind}</dd></div>
          <div><dt>{tr('Last payment', 'Último pago')}</dt><dd data-testid="insight-last">{c.lastPaidText}</dd></div>
          <div><dt>{tr('Payments seen', 'Pagos vistos')}</dt><dd data-testid="insight-count">{c.count}</dd></div>
        </dl>
        <ul className="insight-evidence" aria-label={tr(`Payments to ${c.payee}`, `Pagos a ${c.payee}`)} data-testid="insight-evidence">
          {c.evidence.map((e) => (
            <li key={e.transactionId}>
              <button className="btn-link" onClick={() => ui.openAdd({ editId: e.transactionId })} aria-label={tr(`Open payment: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`, `Abrir pago: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`)}>{e.dateText}</button>
              <span className="muted">{e.accountName}</span>
              <span className="num">{e.amountText}</span>
            </li>
          ))}
        </ul>
      </Finding>
      {proposal && (
        <RecurringDialog kind={proposal.kind} once={false} proposal={proposal}
          onClose={() => { setProposal(null); toast({ message: SCHEDULE_PROPOSAL_UI.cancelled }); }}
          onSaved={(name) => { setProposal(null); toast({ message: SCHEDULE_PROPOSAL_UI.saved(name) }); }} />
      )}
    </>
  );
}
