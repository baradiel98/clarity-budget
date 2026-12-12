import { tr } from '@clarity/shared';
import { INSIGHT_ACKNOWLEDGE, INSIGHT_CHANGED, INSIGHT_DISMISS_NOTE_SAVED, INSIGHT_REVIEWED, INSIGHT_TOAST, INSIGHTS_DISMISS_NOTE, type InsightMark } from '@clarity/insights';
import { useInsightStates } from '../state/insights';
import { useToast } from '../ui/Toast';

/**
 * Phase 6F: the same controls on every kind of finding: a Reviewed badge, a note when its evidence changed since the
 * user acted, and Dismiss / Mark as reviewed (saved with undo, or for the session in demo mode).
 */
export function ReviewedBadge({ c }: { c: InsightMark }) {
  return c.reviewed ? <span className="badge pos" data-testid="insight-reviewed">{INSIGHT_REVIEWED}</span> : null;
}

export function ChangedNote({ c }: { c: InsightMark }) {
  return c.changedFrom ? <p className="hint insight-changed" data-testid="insight-changed">{INSIGHT_CHANGED(c.changedFrom)}</p> : null;
}

export function DismissNote({ testId }: { testId?: string }) {
  const { saved } = useInsightStates();
  return <p className="hint" data-testid={testId}>{saved ? INSIGHT_DISMISS_NOTE_SAVED : INSIGHTS_DISMISS_NOTE}</p>;
}

/** Dismiss and Mark as reviewed for one finding; `label` names it in the buttons and toasts. */
export function StateActions({ c, title, label, prefix }: { c: InsightMark; title: string; label: string; prefix: string }) {
  const states = useInsightStates();
  const toast = useToast();
  const act = async (what: 'dismissed' | 'acknowledged') => {
    const r = await (what === 'dismissed' ? states.dismiss(c) : states.acknowledge(c));
    if (r.ok) toast({ message: INSIGHT_TOAST(title, what, states.saved), action: { label: tr('Undo', 'Deshacer'), run: r.undo } });
  };
  return (
    <>
      {!c.reviewed && <button className="btn btn-ghost btn-sm" aria-label={`${INSIGHT_ACKNOWLEDGE}: ${label}`} data-testid={`${prefix}-acknowledge`} onClick={() => void act('acknowledged')}>{INSIGHT_ACKNOWLEDGE}</button>}
      <button className="btn btn-ghost btn-sm" aria-label={tr(`Dismiss${prefix === 'insight' ? ' insight' : prefix === 'spending' ? ' spending change' : ''}: ${label}`, `Descartar${prefix === 'insight' ? ' hallazgo' : prefix === 'spending' ? ' cambio de gasto' : ''}: ${label}`)} data-testid={`${prefix}-dismiss`} onClick={() => void act('dismissed')}>{tr('Dismiss', 'Descartar')}</button>
    </>
  );
}
