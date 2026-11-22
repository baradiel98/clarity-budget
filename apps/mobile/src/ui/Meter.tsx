import { View } from 'react-native';
import { useTheme } from './theme';

/**
 * Phase 8G: a progress bar (budget spent), as the web `.meter`: accent fill, negative when over; an optional thin mark
 * shows how far through the month today is. Decorative for screen readers: the label says it in words.
 */
export function Meter({ pct, over, mark, large, label, testID }: { pct: number; over?: boolean; mark?: number | null; large?: boolean; label: string; testID?: string }) {
  const { c } = useTheme();
  const h = large ? 8 : 6;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} testID={testID} style={{ height: h, borderRadius: h / 2, backgroundColor: c.surfaceMuted }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, borderRadius: h / 2, backgroundColor: over ? c.negative : c.accent }} />
      {mark != null && <View style={{ position: 'absolute', top: -3, bottom: -3, left: `${mark}%`, width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: c.textTertiary }} />}
    </View>
  );
}
