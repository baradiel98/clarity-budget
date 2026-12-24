import { Animated, View } from 'react-native';
import { useCatchUp, useDrawIn, useReveal } from './motion';
import { useTheme } from './theme';

/**
 * Phase 8G: a progress bar (budget spent), as the web `.meter`: accent fill, negative when over; an optional thin mark
 * shows how far through the month today is. Decorative for screen readers: the label says it in words.
 */
export function Meter({ pct, over, mark, large, label, testID, color }: { pct: number; over?: boolean; mark?: number | null; large?: boolean; label: string; testID?: string; /** Phase 23: a category's own colour */ color?: string }) {
  const { c } = useTheme();
  const h = large ? 12 : 8;
  const rv = useReveal();
  const grow = useDrawIn({ native: true, start: rv.seen }); // Phase 21b/c: the fill grows from the left (web grow-x) once in view
  const now = Math.min(100, pct), behind = useCatchUp(now); // Phase 55: and follows a share that changed
  return (
    <View ref={rv.ref} onLayout={rv.onLayout} accessible accessibilityRole="image" accessibilityLabel={label} testID={testID} style={{ height: h, borderRadius: h / 2, backgroundColor: c.surfacePressed }}>
      <Animated.View testID={testID ? `${testID}-fill` : undefined} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${now}%`, borderRadius: h / 2, backgroundColor: over ? c.negative : color ?? c.accent, transformOrigin: 'left', transform: [{ scaleX: grow }, ...(now > 0 ? [{ scaleX: behind.interpolate({ inputRange: [-100, 100], outputRange: [(now - 100) / now, (now + 100) / now] }) }] : [])] }} />
      {mark != null && <View style={{ position: 'absolute', top: -2, bottom: -2, left: `${mark}%`, width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: c.text }} />}
    </View>
  );
}

