import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { reduceMotion, useCatchUp, useDrawIn, useReveal } from './motion';
import { mixHex, useTheme } from './theme';

/** Two waves side by side, so moving by half the width repeats without a seam (the web's Budget.tsx). */
const WAVE = 'M0 12V6Q25 0 50 6T100 6T150 6T200 6V12Z';

/** Phase 27 (the web's `.liquid`): a budget tile filled to the share spent. It rises once as it comes into view and its surface moves slowly; still under Reduce Motion. */
export function Liquid({ pct, color, label, index }: { pct: number; color: string; /** Left out where the words beside it already say it. */ label?: string; index: number }) {
  const { scheme } = useTheme();
  const [h, setH] = useState(176);
  const rv = useReveal();
  const rise = useDrawIn({ native: true, start: rv.seen, duration: 1500, delay: Math.min(index, 8) * 90 });
  const wave = useRef(new Animated.Value(0)).current;
  const share = Math.max(0, Math.min(100, pct));
  const behind = useCatchUp(share); // Phase 55: a level that changed rises or sinks to it
  const moving = share > 0 && share < 100;
  useEffect(() => {
    if (!moving) return;
    let live = true;
    let loop: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live || still) return;
      loop = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 4500, easing: Easing.linear, useNativeDriver: true }));
      loop.start();
    });
    return () => { live = false; loop?.stop(); };
  }, [wave, moving]);
  const [w, setW] = useState(170);
  const fill = scheme === 'dark' ? color : mixHex(color, '#FFFFFF', 0.8);
  return (
    <View ref={rv.ref} pointerEvents="none" {...(label ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const })} testID="liquid"
      onLayout={(e) => { setH(e.nativeEvent.layout.height); setW(e.nativeEvent.layout.width); rv.onLayout(); }} style={{ position: 'absolute', inset: 0 }}>
      <Animated.View testID="liquid-fill" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${share}%`, backgroundColor: fill, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [(h * share) / 100 + 12, 0] }) }, { translateY: behind.interpolate({ inputRange: [-100, 100], outputRange: [h, -h] }) }] }}>
        {/* under the tile's edge: what shows while a falling level is still above its new place */}
        <View style={{ position: 'absolute', left: 0, right: 0, top: '100%', height: h, backgroundColor: fill }} />
        {moving && (
          <Animated.View style={{ position: 'absolute', left: 0, top: -10, width: w * 2, height: 11, transform: [{ translateX: wave.interpolate({ inputRange: [0, 1], outputRange: [0, -w] }) }] }}>
            <Svg width="100%" height="100%" viewBox="0 0 200 12" preserveAspectRatio="none"><Path d={WAVE} fill={fill} /></Svg>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}
