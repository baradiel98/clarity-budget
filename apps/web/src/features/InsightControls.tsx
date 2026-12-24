import { tr } from '@clarity/shared';
import { AnimatePresence } from 'motion/react';
import type { ReactNode } from 'react';
import { INSIGHTS_PAGE, INSIGHT_ACKNOWLEDGE, INSIGHT_CHANGED, INSIGHT_DISMISS_NOTE_SAVED, INSIGHT_REVIEWED, INSIGHT_TOAST, INSIGHTS_DISMISS_NOTE, INSIGHTS_SHOW_DISMISSED, type InsightMark } from '@clarity/insights';
import { useInsightStates } from '../state/insights';
import { useToast } from '../ui/Toast';
import { MovingRow } from '../ui/Unfold';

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

/**
 * Phase 28: every finding reads the same way: a name, one plain sentence, one main button. What it was compared with, the
 * payments behind it and the other choices are under More. Cautions stay in view.
 */
export function Finding({ id, testId, className = '', icon, title, badges, line, notes, main, children, actions, c }: {
  id: string; testId: string; className?: string; icon: ReactNode; title: string; badges?: ReactNode; line: string; notes?: ReactNode; main?: ReactNode; children: ReactNode; actions: ReactNode; c: InsightMark;
}) {
  const hid = id.replace(/[^a-z0-9]/gi, '-');
  return (
    <article className={`insight ${className}`} aria-labelledby={hid} data-testid={testId}>
      <div className="insight-head">
        <span className="cat-icon" aria-hidden>{icon}</span>
        <div className="insight-title">
          <div className="insight-name"><h3 id={hid} className="t-headline">{title}</h3><span className="insight-badges">{badges}<ReviewedBadge c={c} /></span></div>
          <p className="insight-line" data-testid={`${testId}-line`}>{line}</p>
          <ChangedNote c={c} />
          {notes}
        </div>
      </div>
      <div className="insight-foot">
        {main}
        <details className="insight-why insight-more">
          <summary aria-label={INSIGHTS_PAGE.moreAbout(title)}>{INSIGHTS_PAGE.more}</summary>
          <div className="insight-body">{children}<div className="insight-actions">{actions}</div></div>
        </details>
      </div>
    </article>
  );
}

/** The space between the parts of an insights card (daybreak.css). */
const GAP = 10;

/** Phase 55: a list of findings: a dismissed one closes up, one brought back opens in its place, and the list goes with its last one. */
export function FindingList<C extends { id: string }>({ cards, testId, children }: { cards: readonly C[]; testId?: string; children: (c: C) => ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {cards.length > 0 && (
        <MovingRow key="list" className="insight-list" gap={GAP} {...(testId ? { testId } : {})}>
          <AnimatePresence initial={false}>{cards.map((c) => <MovingRow key={c.id}>{children(c)}</MovingRow>)}</AnimatePresence>
        </MovingRow>
      )}
    </AnimatePresence>
  );
}

/** "Show N dismissed" under a list of findings: opens with the first one dismissed and closes with the last one back. */
export function Restore({ count, onClick, testId }: { count: number; onClick: () => void; testId: string }) {
  return (
    <AnimatePresence initial={false}>
      {count > 0 && <MovingRow key="restore" gap={GAP}><div className="row"><button className="btn btn-ghost btn-sm" onClick={onClick} data-testid={testId}>{INSIGHTS_SHOW_DISMISSED(count)}</button></div></MovingRow>}
    </AnimatePresence>
  );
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
