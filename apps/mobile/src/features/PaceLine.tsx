import { useMemo, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { budgetPace, PACE_UI, paceHeadline, safeToSpendPerDay, weeklySpending, weeklyWords } from '@clarity/data';
import type { Dashboard } from '@clarity/engine';
import type { ISODate, WorkspaceData } from '@clarity/shared';
import { useDrawIn, useReveal } from '../ui/motion';
import { T } from '../ui/Text';
import { FONT, useTheme } from '../ui/theme';
import { FoldArrow, Unfold } from '../ui/Unfold';
import { WeeklyBars } from '../ui/WeeklyBars';
import { WeekCard } from './WeekCard';

/** Phase 30 (the web's features/PaceLine.tsx): this month's pace in one sentence; it opens into spending by week. Nothing without a budget. */
export function PaceLine({ data, today, sts, onOpen }: { data: WorkspaceData; today: ISODate; sts: Dashboard['safeToSpend']; onOpen: (transactionId: string) => void }) {
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  const [open, setOpen] = useState(false);
  const pace = useMemo(() => budgetPace(data, today), [data, today]);
  const weeks = useMemo(() => weeklySpending(data, today), [data, today]);
  const rv = useReveal();
  const grow = useDrawIn({ native: true, start: rv.seen });
  if (!pace || pace.budgetedCents <= 0) return null;
  const h = paceHeadline(pace, cur);
  const warn = h.tone === 'fast' || h.tone === 'over';
  const used = Math.min(1, Math.max(0, pace.spentCents / pace.budgetedCents));
  const cash = safeToSpendPerDay(sts, today)?.cents ?? 0;
  const against = weeklyWords(weeks, cur);
  return (
    <View testID="pace-line" ref={rv.ref} onLayout={rv.onLayout} style={{ borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable testID="pace-head" accessibilityRole="button" accessibilityLabel={`${h.title}, ${h.rest}`} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ paddingVertical: 14, gap: 10, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T color={warn ? 'warning' : 'text'} style={{ fontFamily: FONT.semibold }}>{h.title}</T>
            <T color="textSecondary" num>{h.rest}</T>
          </View>
          <FoldArrow open={open} color={c.textTertiary} />
        </View>
        <View style={{ height: 14, justifyContent: 'center' }}>
          <View style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: c.surfacePressed }}>
            <Animated.View testID="pace-fill" style={{ width: `${used * 100}%`, height: 6, borderRadius: 3, backgroundColor: warn ? c.warning : c.positive, transformOrigin: 'left', transform: [{ scaleX: grow }] }} />
          </View>
          <View style={{ position: 'absolute', left: `${(pace.day / pace.daysInMonth) * 100}%`, marginLeft: -2, width: 2, height: 14, borderRadius: 1, backgroundColor: c.text }} />
        </View>
      </Pressable>
      <Unfold open={open}>{() => (
        <View testID="pace-body" style={{ gap: 12, paddingBottom: 16 }}>
          {against && <T variant="footnote">{against}</T>}
          <WeeklyBars w={weeks} currency={cur} today={today} detail={(week) => <WeekCard data={data} today={today} week={week} onOpen={onOpen} />} />
          {h.perDayCents !== null && cash < h.perDayCents && <T variant="footnote" color="warning">{PACE_UI.cashLess(cash, cur)}</T>}
          <T variant="footnote" color="textSecondary">{PACE_UI.counts}</T>
        </View>
      )}</Unfold>
    </View>
  );
}
