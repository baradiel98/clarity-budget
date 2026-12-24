import { tr } from '@clarity/shared';
import { useRef, useState, type ReactNode } from 'react';
import { Animated, View } from 'react-native';
import { INSIGHTS_PAGE, INSIGHT_ACKNOWLEDGE, INSIGHT_CHANGED, INSIGHT_DISMISS_NOTE_SAVED, INSIGHT_REVIEWED, INSIGHT_TOAST, INSIGHTS_DISMISS_NOTE, INSIGHTS_SHOW_DISMISSED, type InsightMark } from '@clarity/insights';
import { useInsightStates } from '../state/insights';
import { Button, LinkButton } from '../ui/Button';
import { Badge } from '../ui/Card';
import { IconBubble } from '../ui/ListRow';
import { T } from '../ui/Text';
import { useFollow } from '../ui/motion';
import { useTheme } from '../ui/theme';
import { Unfold } from '../ui/Unfold';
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

/** "Show N dismissed" under the findings: it opens with the first one dismissed and closes with the last one back. */
export function Restore({ count, onPress, testID, gap }: { count: number; onPress: () => void; testID: string; gap: number }) {
  const last = useRef(count);
  if (count > 0) last.current = count; // while it closes it still says what it said
  return <Unfold open={count > 0} gap={gap}><LinkButton title={INSIGHTS_SHOW_DISMISSED(last.current)} onPress={onPress} testID={testID} /></Unfold>;
}

/**
 * Phase 28: every finding reads the same way: a name, one plain sentence, at most one main button. What it was compared
 * with, the payments behind it and the other choices are under More. Cautions stay in view.
 */
export function Finding({ testID, toggleID, first, icon, title, badges, line, notes, main, children, actions, c }: {
  testID: string; toggleID: string; first: boolean; icon: ReactNode; title: string; badges?: ReactNode; line: string; notes?: ReactNode; main?: ReactNode; children: ReactNode; actions: ReactNode; c: InsightMark;
}) {
  const { c: col } = useTheme();
  const [open, setOpen] = useState(false);
  // Phase 55: once the finding above it has gone, it moves up to the title instead of jumping there
  const apart = useFollow(first ? 0 : 1, { native: false });
  return (
    <Animated.View testID={testID} style={{ gap: 8, paddingTop: apart.interpolate({ inputRange: [0, 1], outputRange: [4, 14] }), marginTop: apart.interpolate({ inputRange: [0, 1], outputRange: [0, 8] }), borderTopWidth: first ? 0 : 1, borderTopColor: col.border }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <IconBubble>{icon}</IconBubble>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 }}>
            <T variant="headline" accessibilityRole="header">{title}</T>
            {badges}
            <ReviewedBadge c={c} />
          </View>
          <T testID={`${testID}-line`}>{line.replace(/ (\S+)$/, '\u00a0$1')}</T>{/* a date never splits over two lines */}
          <ChangedNote c={c} />
          {notes}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 8, ...(main ? {} : { marginLeft: 46 }) }}>
        {main}
        <LinkButton title={open ? INSIGHTS_PAGE.less : INSIGHTS_PAGE.more} accessibilityLabel={open ? INSIGHTS_PAGE.lessAbout(title) : INSIGHTS_PAGE.moreAbout(title)} onPress={() => setOpen((x) => !x)} testID={toggleID} expanded={open} />
      </View>
      <Unfold open={open} gap={8}>{() => (
        <View style={{ gap: 10 }}>
          {children}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{actions}</View>
        </View>
      )}</Unfold>
    </Animated.View>
  );
}

/** The figures behind a finding, two to a row. */
export function Facts({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, columnGap: 12 }}>{children}</View>;
}
export function Fact({ k, v, testID }: { k: string; v: string | number; testID?: string }) {
  return (
    <View style={{ minWidth: '45%', flexGrow: 1, gap: 1 }}>
      <T variant="caption" color="textTertiary">{k}</T>
      <T style={{ fontFamily: 'Inter_600SemiBold' }} testID={testID}>{String(v)}</T>
    </View>
  );
}

/** A section's long explanation, behind one line. */
export function HowCompared({ testID, title = INSIGHTS_PAGE.how, children }: { testID: string; title?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <LinkButton title={title} onPress={() => setOpen((x) => !x)} testID={testID} expanded={open} />
      <Unfold open={open} gap={6} style={{ gap: 6 }}>{children}</Unfold>
    </View>
  );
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
