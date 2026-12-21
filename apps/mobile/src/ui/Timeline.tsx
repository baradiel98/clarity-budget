import { useState } from 'react';
import { Animated, View } from 'react-native';
import { HOME_UI, type HomeTimeline } from '@clarity/data';
import { formatCents, formatShortDate, type CurrencyCode, type ISODate } from '@clarity/shared';
import { MOTION, useDrawIn, useReveal } from './motion';
import { T } from './Text';
import { useTheme } from './theme';

const PAY = '#8FF0B4';
const PAY_TEXT = '#B5F7CE';
/** The line starts and ends this far inside the card, so its first and last marks are not cut off. */
const INSET = 6;

/**
 * Phase 23 (the web's ui/Timeline.tsx): Safe to Spend's period on its blue card. Bright from today to the lowest
 * point, then faded to the last day; paydays are green pins above, bills and transfers ticks below, and the lowest
 * point is a ring with its date and amount. Described in words for screen readers; every mark is `buildHomeTimeline`'s.
 */
export function Timeline({ line, end, currency, showLow }: { line: HomeTimeline; end: ISODate; currency: CurrencyCode; showLow: boolean }) {
  const { c } = useTheme();
  const [w, setW] = useState(300);
  const rv = useReveal();
  const grow = useDrawIn({ native: true, start: rv.seen, duration: MOTION.sweep });
  const low = `${HOME_UI.lowest(line.low.date)} ${formatCents(line.low.cents, currency)}`;
  const drop = w < 300 || low.length > 26; // no room between "Today" and the last day: its own line
  const x = (pct: number) => INSET + (pct / 100) * (w - 2 * INSET);
  /** Centred on its mark, kept inside the line. */
  const label = (pct: number, text: string, lead: number, trail: number) => {
    const tw = Math.ceil(text.length * 7.6);
    return { position: 'absolute' as const, width: tw, textAlign: 'center' as const, left: Math.max(lead, Math.min(x(pct) - tw / 2, w - trail - tw)) };
  };
  const first = line.paydays[0];
  const small = { fontSize: 13, lineHeight: 18, color: '#FFFFFF' } as const;
  return (
    <View testID="timeline" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: drop ? 122 : 100, marginTop: 14 }}>
      <View ref={rv.ref} onLayout={rv.onLayout} accessible accessibilityRole="image" accessibilityLabel={line.summary} testID="timeline-pic" style={{ position: 'absolute', left: 0, right: 0, top: 26, height: 48 }}>
        <View style={{ position: 'absolute', left: INSET - 2, right: INSET - 2, top: 24, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.45)' }} />
        <Animated.View style={{ position: 'absolute', left: INSET - 2, top: 24, height: 4, borderRadius: 2, width: Math.max(0, x(line.low.pct) - INSET + 2), backgroundColor: '#FFFFFF', transformOrigin: 'left', transform: [{ scaleX: grow }] }} />
        {line.bills.map((m) => <View key={m.id} testID="timeline-out" style={{ position: 'absolute', left: x(m.pct) - 1, top: 34, width: 2, height: 9, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.8)' }} />)}
        {line.paydays.map((m) => (
          <View key={m.id} testID="timeline-in" style={{ position: 'absolute', left: x(m.pct) - 5, top: 0, width: 10, height: 22, alignItems: 'center' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PAY }} />
            <View style={{ width: 2, flex: 1, backgroundColor: PAY }} />
          </View>
        ))}
        <View testID="timeline-low" style={{ position: 'absolute', left: x(line.low.pct) - 10, top: 16, width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: line.low.cents < 0 ? '#FFD0D0' : '#FFFFFF', backgroundColor: c.hero }} />
      </View>
      {first && <T accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={1.1} numberOfLines={1} style={[small, label(first.pct, HOME_UI.payday(first.date), 0, 0), { top: 0, color: PAY_TEXT, fontFamily: 'Inter_600SemiBold' }]}>{HOME_UI.payday(first.date)}</T>}
      <T accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={1.1} style={[small, { position: 'absolute', left: 0, top: 78 }]}>{HOME_UI.today}</T>
      {showLow && <T testID="sts-low" num maxFontSizeMultiplier={1.1} numberOfLines={1} style={[small, label(line.low.pct, low, drop ? 0 : 44, drop ? 0 : 50), { top: drop ? 98 : 78, fontFamily: 'Inter_700Bold' }]}>{low}</T>}
      <T accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={1.1} style={[small, { position: 'absolute', right: 0, top: 78 }]}>{formatShortDate(end)}</T>
    </View>
  );
}
