import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { Circle } from 'react-native-svg';

/**
 * Phase 21b: the web's draw-in motion on the phone (apps/web/src/styles/refresh.css + base.css `grow-x`/`grow-y`), with
 * React Native's own Animated (no new dependency). Every chart keeps its final geometry in its props; only a
 * stroke-dash offset or a scale moves, so the figures and what screen readers hear never change.
 * Reduce Motion (iOS) / Remove animations (Android): everything is drawn at once.
 */

/** The web's `--ease-out` (cubic-bezier(0.16, 1, 0.3, 1)) and durations. */
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const MOTION = { chart: 700, sweep: 900, slow: 320, base: 200 } as const;

/** Read once, then kept current, so later charts know at their first frame. */
let reduced: boolean | null = null;
let watching = false;
function watch(): void {
  if (watching) return;
  watching = true;
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => { reduced = v; });
}
export async function reduceMotion(): Promise<boolean> {
  watch();
  if (reduced !== null) return reduced;
  try { reduced = (await AccessibilityInfo.isReduceMotionEnabled?.()) ?? false; } catch { reduced = false; }
  return reduced;
}

/**
 * A value that runs 0 → 1 once, when the chart first appears (as a CSS animation runs once per element).
 * `native`: true for transforms and opacity (UI thread); false for SVG props such as strokeDashoffset.
 */
export function useDrawIn({ delay = 0, duration = MOTION.chart, native }: { delay?: number; duration?: number; native: boolean }): Animated.Value {
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    let live = true;
    let run: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live) return;
      if (still) { v.setValue(1); return; }
      run = Animated.timing(v, { toValue: 1, duration, delay, easing: EASE_OUT, useNativeDriver: native });
      run.start();
    });
    return () => { live = false; run?.stop(); v.setValue(1); };
    // runs once per mount, like the web's CSS animation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}

/**
 * A value that follows `to` (the web's CSS transitions: the Reports guide and the lit month). It starts at `to` (no
 * motion on first show) and eases to each new value; under Reduce Motion it jumps.
 */
export function useFollow(to: number, { duration = MOTION.slow, native }: { duration?: number; native: boolean }): Animated.Value {
  const v = useRef(new Animated.Value(to)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; v.setValue(to); return; }
    let live = true;
    let run: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live) return;
      if (still) { v.setValue(to); return; }
      run = Animated.timing(v, { toValue: to, duration, easing: EASE_OUT, useNativeDriver: native });
      run.start();
    });
    return () => { live = false; run?.stop(); };
  }, [to, duration, native, v]);
  return v;
}

/** An SVG circle whose strokeDashoffset can be animated. */
export const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * For tests only. The jest setup (test/setup-motion.ts) sets `true` so screens render their final drawing at once (as
 * Reduce Motion does) and frame ticks do not re-render outside act(); test/motion.test.tsx sets `false` or `null`.
 */
export function setReducedMotionForTests(v: boolean | null): void { reduced = v; }
