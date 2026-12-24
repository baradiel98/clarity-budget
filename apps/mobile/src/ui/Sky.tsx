import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, Easing, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { reduceMotion } from './motion';
import { useTheme } from './theme';

/** The web's four soft colours (daybreak.css): size and place in % of the screen, and one way of the drift in ms. */
const GLOWS = [
  { w: 150, h: 88, left: 4, top: -18, ms: 17_000, solid: 0.25 },
  { w: 140, h: 82, left: -48, top: 2, ms: 22_000, solid: 0.25 },
  { w: 170, h: 90, left: -22, top: 42, ms: 26_000, solid: 0.3 },
  { w: 100, h: 56, left: 28, top: 36, ms: 20_000, solid: 0.25 },
] as const;
const STARS = [[9, 7, 1.2], [24, 19, 1], [38, 5, 1.2], [57, 15, 1], [71, 8, 1.3], [88, 21, 1], [15, 34, 1.1], [47, 30, 1.2], [79, 40, 1], [31, 45, 1]] as const;

/**
 * Phase 27 (Daybreak, the web's ui/Sky.tsx): four soft colours drifting slowly behind a screen, and stars when the app is
 * dark. Gradients moved by transforms on the UI thread only; still under Reduce Motion, and not drawn at all under Reduce
 * Transparency. Decorative: no touches, nothing for screen readers.
 */
export function Sky({ stars = true }: { /** The setup and unlock pages have their own, only around the moon. */ stars?: boolean }) {
  const { sky, skyStrength, solid, scheme, bg } = useSky();
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (solid) return;
    let live = true;
    let loop: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live || still) return;
      const leg = (toValue: number) => Animated.timing(drift, { toValue, duration: 20_000, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      loop = Animated.loop(Animated.sequence([leg(1), leg(0)]));
      loop.start();
    });
    return () => { live = false; loop?.stop(); };
  }, [drift, solid]);
  if (solid) return null;
  return (
    <View testID="sky" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: bg, opacity: 1 }}>
      <View style={{ position: 'absolute', inset: 0, opacity: skyStrength }}>
        {GLOWS.map((g, i) => {
          const way = i % 2 ? -1 : 1; // neighbours drift apart
          return (
            <Animated.View key={i} style={{ position: 'absolute', width: `${g.w}%`, height: `${g.h}%`, left: `${g.left}%`, top: `${g.top}%`,
              transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 34 * way] }) }, { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -30] }) }, { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }] }}>
              <Svg width="100%" height="100%">
                <Defs>
                  <RadialGradient id={`sky${sky[i]!.slice(1)}`} cx="50%" cy="50%" rx="50%" ry="50%">
                    <Stop offset={g.solid} stopColor={sky[i]!} stopOpacity={1} /><Stop offset="1" stopColor={sky[i]!} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#sky${sky[i]!.slice(1)})`} />
              </Svg>
            </Animated.View>
          );
        })}
      </View>
      {stars && scheme === 'dark' && <Svg testID="stars" width="100%" height="100%" style={{ position: 'absolute' }}>{STARS.map(([x, y, r]) => <Circle key={x} cx={`${x}%`} cy={`${y}%`} r={r} fill="#FFFFFF" fillOpacity={0.55} />)}</Svg>}
    </View>
  );
}

function useSky() {
  const { p, scheme, oled, solid, c } = useTheme();
  return useMemo(() => ({ sky: (scheme === 'dark' ? p.skyDark : p.sky).slice(1), skyStrength: oled ? 0.45 : 1, solid, scheme, bg: c.bg }), [p, scheme, oled, solid, c.bg]);
}

/** A whole screen on the sky. The ground under it is opaque, so one screen never shows through another as they slide. */
export function Ground({ children, style, testID, stars }: { children: ReactNode; style?: ViewStyle; testID?: string; stars?: boolean }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ flex: 1, backgroundColor: c.bg }, style]}><Sky {...(stars === undefined ? {} : { stars })} />{children}</View>;
}
