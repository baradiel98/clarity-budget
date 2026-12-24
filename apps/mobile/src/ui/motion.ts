import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, type View } from 'react-native';

type ViewInstance = ComponentRef<typeof View>;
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
let asking: Promise<boolean> | null = null;
export async function reduceMotion(): Promise<boolean> {
  watch();
  if (reduced !== null) return reduced;
  // charts that appear together share one question
  asking ??= (async () => {
    try { reduced = (await AccessibilityInfo.isReduceMotionEnabled?.()) ?? false; } catch { reduced = false; }
    asking = null;
    return reduced;
  })();
  return asking;
}

/** Known now, without waiting: true also while the phone has not answered yet, so nothing moves before it is allowed to. */
export const stillNow = (): boolean => reduced !== false;

/**
 * A value that runs 0 → 1 once, when the chart first comes into view (`start`; see useReveal), as a CSS animation runs
 * once per element. `native`: true for transforms and opacity (UI thread); false for SVG props such as strokeDashoffset.
 * Under Reduce Motion it is 1 from the start, in view or not.
 */
export function useDrawIn({ delay = 0, duration = MOTION.chart, native, start = true }: { delay?: number; duration?: number; native: boolean; start?: boolean }): Animated.Value {
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const ran = useRef(false);
  // a chart waiting below the fold is still drawn complete at once for Reduce Motion
  useEffect(() => { let live = true; void reduceMotion().then((still) => { if (live && still) v.setValue(1); }); return () => { live = false; }; }, [v]);
  useEffect(() => {
    if (!start || ran.current) return;
    ran.current = true;
    let live = true;
    let run: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live) return;
      if (still) { v.setValue(1); return; }
      run = Animated.timing(v, { toValue: 1, duration, delay, easing: EASE_OUT, useNativeDriver: native });
      run.start();
    });
    return () => { live = false; run?.stop(); v.setValue(1); };
    // runs once, when `start` first turns true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);
  return v;
}

/**
 * Phase 21c: start a chart's animation when it scrolls into view, not when its screen opens. `Screen` provides a
 * RevealContext and pings it as the page scrolls; outside a Screen (no context) charts start at once.
 */
export type Measure = (node: ViewInstance, done: (top: number, height: number) => void) => void;
export type Reveal = { subscribe: (check: () => void) => () => void; /** tests only; devices use measureInWindow */ measure?: Measure };
const measureInWindow: Measure = (node, done) => node.measureInWindow?.((_x: number, y: number, _w: number, h: number) => done(y, h));
export const RevealContext = createContext<Reveal | null>(null);

/** A small ping list: Screen calls `notify` on scroll; each waiting chart re-measures itself. */
export function createReveal(measure?: Measure): Reveal & { notify: () => void } {
  const checks = new Set<() => void>();
  return {
    subscribe: (check) => { checks.add(check); return () => { checks.delete(check); }; },
    notify: () => { for (const check of [...checks]) check(); },
    ...(measure ? { measure } : {}),
  };
}

/** The floating tab bar covers about the bottom 60 points; a chart counts as in view once its top is above that. */
export const TAB_BAR_ROOM = 60;
export function onScreen(top: number, height: number, windowHeight: number): boolean {
  return height > 0 && top < windowHeight - TAB_BAR_ROOM && top + height > 0;
}

/**
 * Attach `ref` and `onLayout` to a chart's outer View; `seen` turns true (and stays true) once any of it is on screen.
 * It measures on layout and on each scroll ping until then, and stops listening after.
 */
export function useReveal(): { ref: RefObject<ViewInstance | null>; onLayout: () => void; seen: boolean } {
  const reveal = useContext(RevealContext);
  const ref = useRef<ViewInstance | null>(null);
  const [seen, setSeen] = useState(reveal === null || reduced === true);
  const check = useCallback(() => {
    const node = ref.current;
    if (node) (reveal?.measure ?? measureInWindow)(node, (y, h) => { if (onScreen(y, h, Dimensions.get('window').height)) setSeen(true); });
  }, [reveal]);
  useEffect(() => (seen || !reveal ? undefined : reveal.subscribe(check)), [seen, reveal, check]);
  return { ref, onLayout: check, seen };
}

/**
 * A value that follows `to` (the web's CSS transitions: the Reports guide and the lit month). It starts at `to` (no
 * motion on first show) and eases to each new value; under Reduce Motion it jumps.
 */
export function useFollow(to: number, { duration = MOTION.slow, easing = EASE_OUT, native }: { duration?: number; easing?: (t: number) => number; native: boolean }): Animated.Value {
  const v = useRef(new Animated.Value(to)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; v.setValue(to); return; }
    let live = true;
    let run: Animated.CompositeAnimation | null = null;
    void reduceMotion().then((still) => {
      if (!live) return;
      if (still) { v.setValue(to); return; }
      run = Animated.timing(v, { toValue: to, duration, easing, useNativeDriver: native });
      run.start();
    });
    return () => { live = false; run?.stop(); };
  }, [to, duration, easing, native, v]);
  return v;
}

/**
 * Phase 55: how far a level still is from where it now belongs. What is drawn has its final size in its props at once; this
 * starts at the old size less the new one and runs to 0, so the level moves there. 0 on first show and under Reduce Motion.
 */
export function useCatchUp(to: number, duration = 700): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  const was = useRef(to);
  const run = useRef({ off: 0, at: 0 });
  useLayoutEffect(() => {
    const from = was.current;
    was.current = to;
    if (from === to || stillNow()) return;
    // changed again on the way: it goes on from where it is (worked out here: the native side has the running value)
    const { off, at } = run.current, off2 = from - to + off * (1 - EASE_OUT(Math.min(1, (Date.now() - at) / duration)));
    run.current = { off: off2, at: Date.now() };
    v.setValue(off2);
    Animated.timing(v, { toValue: 0, duration, easing: EASE_OUT, useNativeDriver: true }).start();
  }, [to, duration, v]);
  return v;
}

/** An SVG circle whose strokeDashoffset can be animated. */
export const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * For tests only. The jest setup (test/setup-motion.ts) sets `true` so screens render their final drawing at once (as
 * Reduce Motion does) and frame ticks do not re-render outside act(); test/motion.test.tsx sets `false` or `null`.
 */
export function setReducedMotionForTests(v: boolean | null): void { reduced = v; asking = null; }
