import { useState } from 'react';
import { Animated, useWindowDimensions, View } from 'react-native';
import type { WeeklySpending } from '@clarity/data';
import { formatCents, formatShortDate, monthNameLong, tr } from '@clarity/shared';
import { useDrawIn, useReveal } from './motion';
import { T } from './Text';
import { useTheme } from './theme';
import { VIZ } from './viz';

/** Text beside the bars grows with the phone's text size up to here, and the bars make room for it. */
const TEXT = 1.4;
const days = (from: string, to: string) => tr(`${formatShortDate(from)}–${Number(to.slice(8))}`, `${Number(from.slice(8))}–${formatShortDate(to)}`);

/**
 * Phase 12D: this month's spending by week against last month's same weeks. Phase 29 (the web's ui/WeeklyBars.tsx): one row
 * per week with two bars on one scale from zero, this month in blue over last month in grey, each with its amount beside it.
 * A week that has not started has no bar of its own and says so. Each row is read as one sentence.
 */
export function WeeklyBars({ w, currency, today }: { w: WeeklySpending; currency: string; today: string }) {
  const { scheme } = useTheme();
  const v = VIZ[scheme];
  const fs = Math.min(useWindowDimensions().fontScale || 1, TEXT);
  const [wide, setWide] = useState(240);
  const rv = useReveal();
  const f = (x: number) => formatCents(x, currency);
  const now = monthNameLong(Number(w.weeks[0]!.from.slice(5, 7)));
  const last = monthNameLong(w.lastMonthLabel.m);
  const max = Math.max(1, ...w.weeks.map((x) => Math.max(x.cents ?? 0, x.lastMonthCents)));
  const longest = Math.max(...w.weeks.flatMap((x) => [f(x.cents ?? 0).length, f(x.lastMonthCents).length]));
  const long = (cents: number) => (Math.max(0, cents) / max) * Math.max(0, wide - (12 + longest * 9) * fs);
  const status = (x: WeeklySpending['weeks'][number]) => (x.cents === null ? tr('not started', 'sin empezar') : x.to > today ? tr('so far', 'hasta ahora') : '');
  const key = (color: string, name: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: color }} /><T variant="footnote" color="textSecondary">{name}</T></View>
  );
  return (
    <View testID="weekly-bars" ref={rv.ref} onLayout={rv.onLayout} style={{ gap: 18 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 18 }}>{key(v.now, now)}{key(v.was, last)}</View>
      {w.weeks.map((x, i) => (
        <View key={x.from} testID="weekly-row" accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
          accessibilityLabel={[days(x.from, x.to), status(x), ...(x.cents === null ? [] : [`${now} ${f(x.cents)}`]), `${last} ${f(x.lastMonthCents)}`].filter(Boolean).join(', ')}>
          <View style={{ width: 84 * fs }}>
            <T variant="callout" maxFontSizeMultiplier={TEXT} color={x.cents === null ? 'textSecondary' : 'text'} style={{ fontSize: 15, lineHeight: 20, fontFamily: x.cents === null ? 'Inter_500Medium' : 'Inter_600SemiBold' }}>{days(x.from, x.to)}</T>
            {status(x) !== '' && <T variant="footnote" maxFontSizeMultiplier={TEXT} color="textSecondary">{status(x)}</T>}
          </View>
          <View style={{ flex: 1, gap: 5 }} {...(i === 0 ? { onLayout: (e) => setWide(e.nativeEvent.layout.width), testID: 'weekly-room' } : {})}>
            {x.cents !== null && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Bar testID="weekly-now" width={long(x.cents)} height={16} color={v.now} index={i} start={rv.seen} />
                <T num maxFontSizeMultiplier={TEXT} style={{ fontSize: 15, lineHeight: 20, fontFamily: 'Inter_700Bold' }}>{f(x.cents)}</T>
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Bar testID="weekly-was" width={long(x.lastMonthCents)} height={8} color={v.was} index={i} start={rv.seen} />
              <T variant="footnote" num maxFontSizeMultiplier={TEXT} color="textSecondary">{f(x.lastMonthCents)}</T>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Grows from its left end once it is in view (at once under Reduce Motion); its width is the figure's from the start. */
function Bar({ width, height, color, index, start, testID }: { width: number; height: number; color: string; index: number; start: boolean; testID: string }) {
  const grow = useDrawIn({ delay: index * 50, native: true, start });
  return <Animated.View testID={testID} style={{ width, height, backgroundColor: color, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6, transformOrigin: 'left', transform: [{ scaleX: grow }] }} />;
}
