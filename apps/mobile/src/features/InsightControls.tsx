import { tr } from '@clarity/shared';
import { View } from 'react-native';
import { INSIGHT_ACKNOWLEDGE, INSIGHT_CHANGED, INSIGHT_DISMISS_NOTE_SAVED, INSIGHT_REVIEWED, INSIGHT_TOAST, INSIGHTS_DISMISS_NOTE, type InsightMark } from '@clarity/insights';
import { useInsightStates } from '../state/insights';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Card';
import { T } from '../ui/Text';
import { useToast } from '../ui/Toast';

/**
 * Phase 6F: the same controls on every kind of finding: a Reviewed badge, a note when its evidence changed since the
 * user acted, and Dismiss / Mark as reviewed (saved with undo, or for the session in demo mode).
 */
export function ReviewedBadge({ c }: { c: InsightMark }) {
  return c.reviewed ? <View testID="insight-reviewed"><Badge label={INSIGHT_REVIEWED} tone="pos" /></View> : null;
}

export function ChangedNote({ c }: { c: InsightMark }) {
  return c.changedFrom ? <T variant="footnote" color="warning" testID="insight-changed">{INSIGHT_CHANGED(c.changedFrom)}</T> : null;
}

export function DismissNote({ testID }: { testID?: string }) {
  const { saved } = useInsightStates();
  return <T variant="footnote" color="textTertiary" testID={testID}>{saved ? INSIGHT_DISMISS_NOTE_SAVED : INSIGHTS_DISMISS_NOTE}</T>;
}

/** Dismiss and Mark as reviewed for one finding; `label` names it in the buttons and toasts. */
export function StateActions({ c, title, label, prefix, dismissKind = 'secondary' }: { c: InsightMark; title: string; label: string; prefix: string; dismissKind?: 'secondary' | 'ghost' }) {
  const states = useInsightStates();
  const toast = useToast();
  const act = async (what: 'dismissed' | 'acknowledged') => {
    const r = await (what === 'dismissed' ? states.dismiss(c) : states.acknowledge(c));
    if (r.ok) toast({ message: INSIGHT_TOAST(title, what, states.saved), action: { label: tr('Undo', 'Deshacer'), run: r.undo } });
  };
  return (
    <>
      {!c.reviewed && <Button small kind="ghost" title={INSIGHT_ACKNOWLEDGE} accessibilityLabel={`${INSIGHT_ACKNOWLEDGE}: ${label}`} testID={`${prefix}-acknowledge`} onPress={() => void act('acknowledged')} />}
      <Button small kind={dismissKind} title={tr('Dismiss', 'Descartar')} accessibilityLabel={tr(`Dismiss${prefix === 'insight' ? ' insight' : prefix === 'spending' ? ' spending change' : ''}: ${label}`, `Descartar${prefix === 'insight' ? ' análisis' : prefix === 'spending' ? ' cambio de gasto' : ''}: ${label}`)} testID={`${prefix}-dismiss`} onPress={() => void act('dismissed')} />
    </>
  );
}
