import { tr } from '@clarity/shared';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { BudgetPace } from '@clarity/data';
import { T } from './Text';
import { useTheme } from './theme';

/**
 * Phase 12C (owner-approved combined design), the native twin of the web PaceChart: budgeted spending this month day
 * by day (solid), last month (faint), an even pace through the budget (dotted), and a flag at today ("$176.75 under").
 * Values from `budgetPace`; one spoken label for the whole picture.
 */
export function PaceChart({ pace, flag, under, label, testID }: { pace: BudgetPace; flag: string; under: boolean; label: string; testID?: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const H = 150, top = 40, bottom = 8, pad = 8;
  const days = Math.max(pace.daysInMonth, pace.lastMonth.length);
  const max = Math.max(pace.budgetedCents, ...pace.thisMonth, ...pace.lastMonth, 1);
  const x = (d: number) => pad + ((d - 1) / Math.max(1, days - 1)) * (w - pad * 2);
  const y = (v: number) => H - bottom - (v / max) * (H - top - bottom);
  const line = (arr: number[]) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const tone = under ? c.positive : c.negative;
  const tx = x(pace.day), ty = y(pace.spentCents);
  const flagW = 132;
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H, marginTop: 8 }}>
      {w > 0 && (
        <>
          <Svg width={w} height={H}>
            <Path d={`M${x(1).toFixed(1)} ${y(pace.budgetedCents / pace.daysInMonth).toFixed(1)} L${x(pace.daysInMonth).toFixed(1)} ${y(pace.budgetedCents).toFixed(1)}`} stroke={c.textTertiary} strokeWidth={1.6} strokeDasharray="1 5" strokeLinecap="round" fill="none" />
            <Path d={line(pace.lastMonth)} stroke={c.borderStrong} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d={line(pace.thisMonth)} stroke={tone} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill="none" testID="pace-now" />
            <Circle cx={tx} cy={ty} r={6} fill={c.surface} stroke={tone} strokeWidth={3} />
          </Svg>
          <View testID="pace-flag" style={{ position: 'absolute', left: Math.min(Math.max(tx - flagW / 2, 0), w - flagW), top: Math.max(0, ty - 46), width: flagW, height: 28, borderRadius: 8, backgroundColor: tone, alignItems: 'center', justifyContent: 'center' }}>
            <T variant="footnote" num style={{ color: c.surface, fontFamily: 'Inter_700Bold' }}>{flag}</T>
          </View>
        </>
      )}
    </View>
  );
}

/** Phase 13: the pace chart's legend (this month, last month, even pace). Decorative: the chart's label says it. */
export function PaceLegend({ month, lastMonth }: { month: string; lastMonth: string }) {
  const { c } = useTheme();
  const key = (color: string, label: string, dotted?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 16, height: 0, borderTopWidth: dotted ? 2 : 3, borderStyle: dotted ? 'dotted' : 'solid', borderColor: color }} />
      <T variant="caption" color="textSecondary">{label}</T>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {key(c.positive, month)}{key(c.borderStrong, lastMonth)}{key(c.textTertiary, tr('Even pace', 'Ritmo parejo'), true)}
    </View>
  );
}
