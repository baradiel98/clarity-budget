import { View } from 'react-native';
import { useTheme } from './theme';

/**
 * Phase 8G: a progress bar (budget spent), as the web `.meter`: accent fill, negative when over; an optional thin mark
 * shows how far through the month today is. Decorative for screen readers: the label says it in words.
 */
export function Meter({ pct, over, mark, large, label, testID, tone }: { pct: number; over?: boolean; mark?: number | null; large?: boolean; label: string; testID?: string; /** Phase 21: on the dark Budget card */ tone?: 'ink' }) {
  const { c } = useTheme();
  const ink = tone === 'ink';
  const h = ink ? 10 : large ? 8 : 6;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} testID={testID} style={{ height: h, borderRadius: h / 2, backgroundColor: ink ? INK.track : c.surfaceMuted }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, pct)}%`, borderRadius: h / 2, backgroundColor: over ? (ink ? INK.over : c.negative) : ink ? INK.fill : c.accent }} />
      {mark != null && <View style={{ position: 'absolute', top: -3, bottom: -3, left: `${mark}%`, width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: ink ? INK.text : c.textTertiary }} />}
    </View>
  );
}

/** Phase 21: the dark Budget card's colours (the same in every scheme; web `--ink-*` in refresh.css). */
export const INK = { text: '#FFFFFF', muted: 'rgba(255,255,255,0.7)', track: 'rgba(255,255,255,0.14)', fill: '#6E92FF', over: '#FF8A8A', chip: 'rgba(255,255,255,0.12)', rule: 'rgba(255,255,255,0.1)' } as const;
