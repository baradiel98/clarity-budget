import { View } from 'react-native';
import type { WeeklySpending } from '@clarity/data';
import { formatCents, formatShortDate, monthNameLong, tr } from '@clarity/shared';
import { T } from './Text';
import { useTheme } from './theme';

/**
 * Phase 12D (owner-approved combined design), the native twin of the web WeeklyBars + WeeklyList: this month's
 * spending by week with last month's weeks as dashed outlines, then the started weeks with their figures.
 */
export function WeeklyBars({ w, currency, today }: { w: WeeklySpending; currency: string; today: string }) {
  const { c } = useTheme();
  const f = (x: number) => formatCents(x, currency);
  const last = monthNameLong(w.lastMonthLabel.m);
  const max = Math.max(1, ...w.weeks.map((x) => Math.max(x.cents ?? 0, x.lastMonthCents)));
  const H = 140;
  const label = tr(`Spending by week. ${w.weeks.map((x) => `${formatShortDate(x.from)} to ${formatShortDate(x.to)}: ${x.cents === null ? 'not started' : f(x.cents)} (${last} ${f(x.lastMonthCents)})`).join('; ')}.`,
    `Gastos por semana. ${w.weeks.map((x) => `${formatShortDate(x.from)} al ${formatShortDate(x.to)}: ${x.cents === null ? 'sin empezar' : f(x.cents)} (${last} ${f(x.lastMonthCents)})`).join('; ')}.`);
  return (
    <View style={{ gap: 10 }}>
      <View testID="weekly-bars" accessible accessibilityRole="image" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        {w.weeks.map((x) => (
          <View key={x.from} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ width: '100%', maxWidth: 56, height: H, justifyContent: 'flex-end' }}>
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.max(2, (x.lastMonthCents / max) * H), borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.textTertiary }} />
              {x.cents !== null && <View testID="weekly-now" style={{ marginHorizontal: 6, height: Math.max(2, (x.cents / max) * H), borderTopLeftRadius: 8, borderTopRightRadius: 8, borderRadius: 4, backgroundColor: c.accent }} />}
            </View>
            <T variant="caption" color="textSecondary" style={{ fontFamily: 'Inter_600SemiBold' }}>{Number(x.from.slice(8))}–{Number(x.to.slice(8))}</T>
          </View>
        ))}
      </View>
      <View testID="weekly-list">
        {w.weeks.filter((x) => x.cents !== null).map((x) => (
          <View key={x.from} testID="weekly-row" style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <T style={{ flexShrink: 1 }}>{tr(`${formatShortDate(x.from)} to ${formatShortDate(x.to)}${x.to > today ? ', so far' : ''}`, `${formatShortDate(x.from)} al ${formatShortDate(x.to)}${x.to > today ? ', hasta ahora' : ''}`)}</T>
              <T num style={{ fontFamily: 'Inter_700Bold' }}>{f(x.cents!)}</T>
            </View>
            <T variant="footnote" color="textSecondary">{last} {f(x.lastMonthCents)}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
