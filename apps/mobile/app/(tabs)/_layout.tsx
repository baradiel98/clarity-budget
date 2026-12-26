import { Tabs, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf, lensCatchUp, lensAt } from '@clarity/data';
import { DESTINATIONS, TERMS } from '@clarity/shared';
import { takeReturnPath } from '../../src/state/language';
import { demoBanner } from '../../src/state/demo';
import { useData, useSession } from '../../src/state/session';
import { nearestTab, tabBar, useTabBarHidden } from '../../src/state/tabBar';
import { lensOver, PILL, RISE, roomAt, SHOWN, SINK, sinkAfter, SLIDE, springOf, STRETCH, TALL, tripOf } from '../../src/state/tabGlass';
import { Glass } from '../../src/ui/Glass';
import { GlassStage, LensInside, NamesBeside, TabFace, type Face } from '../../src/ui/TabGlass';
import { mixHex, rgba, useTheme } from '../../src/ui/theme';

/**
 * Phase 23 (direction A, the owner's choice): a solid bar across the bottom edge with all five names, the current one
 * bold and blue; it never hides. Liquid and Clear (Settings → Preferences → Bar style) keep the floating glass capsule
 * with its lens, which slides away on scroll down. Add is in the header (Screen.tsx), and More opens `settings`, still
 * a tab route so it keeps the bar.
 */
const ORDER = ['index', 'transactions', 'budget', 'planning', 'reports'] as const; // Phase 11A: Reports is a tab (owner)
const ICONS = { index: 'home', transactions: 'transactions', budget: 'budget', planning: 'planning', reports: 'reports' } as const;
// Phase 20: getters, read in the current language at render
const LABELS = {
  get index() { return TERMS.tabs.home; },
  get transactions() { return TERMS.tabs.transactions; },
  get budget() { return DESTINATIONS.budget.title; },
  get planning() { return TERMS.tabs.planning; },
  get reports() { return DESTINATIONS.reports.title; },
};

export default function TabsLayout() {
  // Phase 20: after a language change re-creates the navigators, go back to the screen it was changed on (Settings)
  useEffect(() => {
    const p = takeReturnPath();
    if (p) router.navigate(p as never);
  }, []);
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="transactions" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="planning" />
      <Tabs.Screen name="reports" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

type Rect = { x: number; w: number };
/** The box the lens travels in: wider than any tab. And the narrowest the lens gets while it is moved. */
const LENS_BOX = 200, LENS_MIN = 56;

/**
 * The capsule: tap a tab, or press and slide left or right to move the lens and let go to open the tab under it.
 * Phase 59, in Clear: under a finger, and on its way to a tapped tab, the lens is glass (ui/TabGlass.tsx).
 * In glass, scrolling down slides the tabs away (state/tabBar.ts). With a screen reader on, the tabs never hide;
 * with Reduce Motion, nothing animates.
 */
export function GlassTabBar({ state, navigateToTab }: { state: { index: number; routes: { key: string; name: string }[] }; navigateToTab: (routeKey: string) => void }) {
  const { c, scheme } = useTheme();
  const dark = scheme === 'dark';
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width, tight = wide < 360; // the smallest phones: long names (Spanish) sit closer together
  const s = useSession();
  // Classic (default since Phase 23) docks a solid bar to the bottom edge; Liquid and Clear float a glass capsule
  const bars = barStyleOf(useData().settings);
  const classic = bars === 'classic';
  const demo = s.phase.kind === 'ready' && s.phase.demo;
  const hiddenByScroll = useTabBarHidden();
  // Phase 10L fix: the sample-data note is a banner at the top of each page (state/demo.ts), not a pill over the content
  useEffect(() => { demoBanner.set(!!demo, demo ? s.exitDemo : null); }, [demo, s.exitDemo]);
  const [reader, setReader] = useState(false);
  const [still, setStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled?.().then(setReader);
    void AccessibilityInfo.isReduceMotionEnabled?.().then(setStill);
    const a = AccessibilityInfo.addEventListener?.('screenReaderChanged', setReader);
    const b = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setStill);
    return () => { a?.remove?.(); b?.remove?.(); };
  }, []);
  const hidden = hiddenByScroll && !reader && !classic;
  const clear = bars === 'clear', glassy = clear && !still && !reader; // no glass lens with Reduce Motion or a screen reader: the pill, as before

  const routes = ORDER.map((name) => state.routes.find((r) => r.name === name)).filter((r): r is { key: string; name: string } => !!r);
  const current = state.routes[state.index]?.name;
  const active = routes.findIndex((r) => r.name === current); // -1 on More: no lens
  useEffect(() => { tabBar.show(); }, [state.index]); // a page change brings the tabs back

  // the lens: measured tab rectangles; it sits on the current tab, or follows the finger while dragging
  const rects = useRef<Rect[]>([]);
  const halves = useRef<number[]>([]); // half of each name's width, for how far the glass enlarges it
  const [measured, setMeasured] = useState(0);
  // Phase 33: the lens is a fixed box that travels (its middle is the lens's middle) with the pill inside it, whose width
  // changes. Two views, because the first moves on the native driver (smooth while a page loads) and a width can't.
  const lensX = useRef(new Animated.Value(0)).current;
  const lensW = useRef(new Animated.Value(0)).current;
  const [placed, setPlaced] = useState(false);
  // Phase 59: the glass. `up` while a lens shows (the plain names are away then), `lift` how far the pill has become one,
  // `flat` how much its speed draws it out. The two sizes run in JavaScript, everything else on the phone's own thread.
  const [up, setUp] = useState(false);
  const lift = useRef(new Animated.Value(0)).current, flat = useRef(new Animated.Value(0)).current, tall = useRef(new Animated.Value(PILL)).current;
  const mid = useMemo(() => Animated.add(lensX, LENS_BOX / 2), [lensX]);
  const glass = useRef({ up: false, pressed: false, since: 0, until: 0, goal: -1, timer: undefined as ReturnType<typeof setTimeout> | undefined, speed: 0, at: 0, x: 0 }).current;
  const activeRef = useRef(active);
  activeRef.current = active;
  const SWELL = tight ? 1.015 : 1.03; // the whole bar grows a little under a finger
  const lensOn = (i: number) => { const r = rects.current[i]!; return lensOver(r, halves.current[i] ?? Math.max(12, r.w / 2 - 4), roomAt(BAR_LEFT + r.x + r.w / 2, wide, SWELL)); };
  const swing = (v: Animated.Value, toValue: number, spring: { beat: number; ease: number }, useNativeDriver = true) => Animated.spring(v, { toValue, useNativeDriver, ...springOf(spring) });
  /** The size of a lens over tab `i`, or of the pill there. */
  const shape = (i: number, lens: boolean) => {
    swing(lensW, lens ? lensOn(i).w : rects.current[i]!.w, lens ? RISE : SINK, false).start();
    swing(tall, lens ? TALL : PILL, lens ? RISE : SINK, false).start();
  };
  const raise = () => {
    if (glass.up) return;
    glass.up = true;
    glass.since = Date.now();
    clearTimeout(glass.timer);
    setUp(true);
    swing(lift, 1, RISE).start();
  };
  const sink = () => {
    if (slidingRef.current || glass.pressed) return;
    const i = activeRef.current, r = rects.current[i];
    glass.up = false;
    glass.goal = -1;
    // the names may have moved a little (the chosen one is bold now), and a page that would not open puts the lens back
    if (r) { place(r, true); shape(i, false); }
    swing(flat, 0, STRETCH).start();
    swing(lift, 0, SINK).start(({ finished }) => {
      if (!finished || glass.up) return;
      const now = rects.current[activeRef.current];
      tall.setValue(PILL); if (now) lensW.setValue(now.w);
      setUp(false);
    });
  };
  const sinkIn = (ms: number) => {
    glass.until = Math.max(glass.until, Date.now() + ms);
    clearTimeout(glass.timer);
    glass.timer = setTimeout(sink, Math.max(0, glass.until - Date.now()));
  };
  /** Off to tab `i`; the lens stays up until it is there. */
  const travel = (i: number) => {
    const r = rects.current[i], tabs = rects.current, end = tabs[tabs.length - 1];
    if (!r || !end) return;
    const from = rects.current[glass.goal] ?? rects.current[activeRef.current] ?? r, trip = tripOf(from.x + from.w / 2, r.x + r.w / 2, end.x + end.w);
    glass.goal = i;
    setPlaced(true);
    swing(lensX, r.x + r.w / 2 - LENS_BOX / 2, { beat: SLIDE.beat + SLIDE.far * trip, ease: SLIDE.ease }).start();
    shape(i, true);
    if (trip > 0) Animated.sequence([Animated.timing(flat, { toValue: Math.min(1, 0.35 + trip), duration: 110, useNativeDriver: true }), swing(flat, 0, STRETCH)]).start();
    sinkIn(sinkAfter(Date.now() - glass.since, trip));
  };
  useEffect(() => () => clearTimeout(glass.timer), [glass]);
  useEffect(() => { if (!glassy) { clearTimeout(glass.timer); glass.up = glass.pressed = false; lift.setValue(0); flat.setValue(0); tall.setValue(PILL); setUp(false); } }, [glassy, glass, lift, flat, tall]);
  const slidingRef = useRef(false);
  // Phase 19i: the lens grows a little while dragging and shrinks back, eased (it used to jump between sizes)
  const [dragging, setDragging] = useState(false);
  const lensScale = useRef(new Animated.Value(1)).current;
  const grow = (to: number) => { setDragging(to !== 1); if (still) lensScale.setValue(to); else Animated.spring(lensScale, { toValue: to, useNativeDriver: true, speed: 20, bounciness: 0 }).start(); };
  // the capsule starts EDGE from the screen edge, inside a 1 pt glass border (Classic: at the edge); tab rectangles are measured in its row.
  // On the smallest phones it is a little wider, and that room goes inside its ends: its round corners cut the last name ("Reportes").
  const EDGE = tight ? 4 : 10;
  const BAR_LEFT = classic ? 0 : EDGE + 1;
  const place = (r: Rect | undefined, animate: boolean) => {
    if (!r) return;
    const x = r.x + r.w / 2 - LENS_BOX / 2;
    if (animate && placed && !still) {
      Animated.spring(lensX, { toValue: x, useNativeDriver: true, speed: 18, bounciness: 0 }).start();
      Animated.spring(lensW, { toValue: r.w, useNativeDriver: false, speed: 18, bounciness: 0 }).start();
    } else { lensX.stopAnimation(); lensW.stopAnimation(); lensX.setValue(x); lensW.setValue(r.w); }
    setPlaced(true);
  };
  useEffect(() => { if (active >= 0 && !slidingRef.current && !(glass.up && glass.goal >= 0)) place(rects.current[active], true); }, [active, measured]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (i: number) => { const r = routes[i]; if (r) { void Haptics.selectionAsync(); navigateToTab(r.key); } };
  // the lens sets off before the page is asked for, so opening it cannot delay the start
  const tap = (i: number) => { if (glassy && active >= 0) { raise(); travel(i); } pick(i); };
  const onTouch = (down: boolean) => {
    if (!glassy) return;
    glass.pressed = down;
    if (!down) { if (glass.up) sinkIn(SHOWN - (Date.now() - glass.since)); return; }
    if (active < 0 || !rects.current[active]) return; // on More there is no pill to lift
    glass.until = 0;
    raise();
    glass.since = Date.now();
    shape(glass.goal >= 0 ? glass.goal : active, true);
  };
  // A slide: the lens stays under the finger, as wide as the tab it passes; a finger that came down elsewhere does not pull it
  // over in one jump, the distance eases away (packages/data tabLens.ts, as on the web). Kept current for the one PanResponder.
  const finger = useRef<{ x: number; off: number; since: number; from: number | null } | null>(null);
  const raf = useRef(0);
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { cancelAnimationFrame(raf.current); clearTimeout(rest.current); }, []);
  const DRAG_SCALE = glassy ? 1 : clear ? 1.12 : 1.06; // the glass grows by itself
  const follow = () => {
    cancelAnimationFrame(raf.current);
    const f = finger.current, tabs = rects.current;
    if (!f || !tabs.length) return;
    const left = lensCatchUp(Date.now() - f.since), at = lensAt(f.x - BAR_LEFT + f.off * left, glassy ? tabs.map((_, i) => lensOn(i)) : tabs, LENS_MIN);
    lensX.setValue(at.x + at.w / 2 - LENS_BOX / 2);
    lensW.setValue(f.from === null ? at.w : at.w + (f.from - at.w) * left);
    if ((f.off || f.from !== null) && left > 0) raf.current = requestAnimationFrame(follow);
  };
  const slideBy = {
    start: (x: number) => {
      const r = rects.current[active];
      slidingRef.current = true;
      let from: number | null = null;
      lensX.stopAnimation(); lensW.stopAnimation((w) => { if (glassy && placed) from = w; });
      setPlaced(true);
      if (glassy) { glass.until = 0; glass.goal = -1; glass.speed = 0; glass.at = Date.now(); glass.x = x; raise(); swing(tall, TALL, RISE, false).start(); }
      finger.current = { x, off: r && !still ? r.x + r.w / 2 - (x - BAR_LEFT) : 0, since: Date.now(), from };
      if (DRAG_SCALE === 1) setDragging(true); else grow(DRAG_SCALE);
      follow();
    },
    move: (x: number) => {
      if (!finger.current) return;
      finger.current.x = x;
      follow();
      if (!glassy) return;
      const now = Date.now(), dt = Math.max(1, now - glass.at);
      glass.speed += (Math.abs(x - glass.x) / dt * 1000 - glass.speed) * (1 - Math.exp(-dt / 60));
      glass.at = now; glass.x = x;
      flat.setValue(Math.min(1, glass.speed / 700));
      clearTimeout(rest.current);
      rest.current = setTimeout(() => { glass.speed = 0; swing(flat, 0, STRETCH).start(); }, 50); // the finger stands still
    },
    /** Settles on the tab under the finger, also when that is the page already open; `null` when the touch was taken away. */
    end: (x: number | null) => {
      cancelAnimationFrame(raf.current);
      finger.current = null;
      slidingRef.current = false;
      clearTimeout(rest.current);
      if (DRAG_SCALE === 1) setDragging(false); else grow(1);
      const i = x === null || !rects.current.length ? active : nearestTab(x - BAR_LEFT, rects.current);
      if (glassy && i >= 0 && rects.current[i]) { glass.since = Date.now() - SHOWN; travel(i); }
      else if (i >= 0) place(rects.current[i], true);
      else { setPlaced(false); if (glass.up) sink(); }
      if (x !== null && i >= 0 && i !== active) pick(i);
    },
  };
  const slideRef = useRef(slideBy);
  slideRef.current = slideBy;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: (e) => slideRef.current.start(e.nativeEvent.pageX),
    onPanResponderMove: (_e, g) => slideRef.current.move(g.moveX),
    onPanResponderRelease: (_e, g) => slideRef.current.end(g.moveX),
    onPanResponderTerminationRequest: () => false, // once it slides, the page does not take the finger back
    onPanResponderTerminate: () => slideRef.current.end(null),
  })).current;

  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) slide.setValue(hidden ? 1 : 0);
    else Animated.timing(slide, { toValue: hidden ? 1 : 0, duration: 260, useNativeDriver: true }).start();
  }, [hidden, still]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTabLayout = (i: number) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    rects.current[i] = { x, w: width };
    setMeasured((n) => n + 1);
  };
  const onNameLayout = (i: number) => (e: LayoutChangeEvent) => { halves.current[i] = e.nativeEvent.layout.width / 2; };

  const names = routes.map((r) => LABELS[r.name as keyof typeof ICONS]).join('|');
  const faces = useMemo<Face[]>(() => routes.map((r) => ({ name: ICONS[r.name as keyof typeof ICONS], label: LABELS[r.name as keyof typeof ICONS] })), [names]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useMemo(() => ({ slots: [...rects.current], halves: rects.current.map((r, i) => halves.current[i] ?? Math.max(12, r.w / 2 - 4)) }), [measured]); // eslint-disable-line react-hooks/exhaustive-deps
  const lens = placed && (active >= 0 || dragging);
  const glassReady = glassy && lens && seen.slots.length === routes.length;
  const byGlass = glassReady && up; // the names are the glass's copies now
  const drawnOut = useMemo(() => ({ x: flat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }), y: flat.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }), back: flat.interpolate({ inputRange: [0, 1], outputRange: [1, 1 / 1.12] }) }), [flat]);
  const swell = useMemo(() => lift.interpolate({ inputRange: [0, 1], outputRange: [1, SWELL] }), [lift, SWELL]);
  const pill = dark ? 'rgba(0,0,0,0.72)' : rgba(c.accent, 0.14), pillEdge = dark ? 'rgba(255,255,255,0.14)' : rgba(c.accent, 0.18);

  return (
    <View pointerEvents="box-none" style={classic ? { position: 'absolute', left: 0, right: 0, bottom: 0 } : { position: 'absolute', left: EDGE, right: EDGE, bottom: Math.max(insets.bottom, 10) }}>
      <View style={{ alignItems: 'stretch' }} pointerEvents="box-none">
        <Animated.View
          testID="tab-capsule"
          pointerEvents={hidden ? 'none' : 'auto'}
          accessibilityElementsHidden={hidden}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          style={{ opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 110] }) }] }}
        >
          <Animated.View style={clear ? { transform: [{ scale: swell }] } : null}>
          <Surface classic={classic} clear={clear} bottom={insets.bottom}>
            <View {...pan.panHandlers} testID="tab-row" style={{ flex: 1, flexDirection: 'row', alignItems: 'stretch', paddingVertical: 6, paddingHorizontal: tight ? (classic ? 0 : 6) : 4 }} accessibilityRole="tablist">
              {glassReady && <NamesBeside faces={faces} slots={seen.slots} tight={tight} mid={mid} width={lensW} up={up} active={active} />}
              {lens && (
                <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 6, bottom: 6, left: 0, width: LENS_BOX, alignItems: 'center', justifyContent: 'center',
                  // Phase 19i: while dragging it keeps its resting look (no glossy bubble) and only grows, eased
                  transform: [{ translateX: lensX }, { scaleX: drawnOut.x }, { scaleY: drawnOut.y }, { scale: lensScale }] }}>
                <Animated.View testID="tab-lens"
                  style={{ ...(clear ? { height: tall, overflow: 'hidden' as const } : { flex: 1 }), width: lensW, borderRadius: 999,
                    // Phase 19f: Clear in dark has a dark lens with a light rim (owner's iOS 26 reference). Phase 19j (owner's two
                    // references: "the chosen one to be seen at least a bit"): Clear's lens is a near-black pill in dark (72 %)
                    // and a 14 % accent pill in light, so the chosen tab reads at a glance.
                    backgroundColor: classic ? (dragging ? c.accentSoft : 'transparent') : // Classic: only while a finger slides along the bar
                       clear ? (byGlass ? 'transparent' : pill) : dark ? 'rgba(255,255,255,0.14)' : mixHex(c.accent, '#FFFFFF', 0.08),
                    borderWidth: classic ? 0 : 1, borderColor: clear ? (byGlass ? 'transparent' : pillEdge) : dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.8)',
                    shadowColor: c.accent, shadowOpacity: dark || classic || clear ? 0 : 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
                  {/* the pill gives way to the glass, and comes back as it sinks */}
                  {byGlass && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: pill, opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' }) }]} />}
                  {glassReady && <LensInside faces={faces} slots={seen.slots} halves={seen.halves} tight={tight} mid={mid} lift={lift} narrow={drawnOut.back} up={up} />}
                </Animated.View>
                </Animated.View>
              )}
              {routes.map((r, i) => {
                const name = r.name as keyof typeof ICONS;
                const on = i === active;
                return (
                  <Pressable
                    key={r.key}
                    onLayout={onTabLayout(i)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={LABELS[name]}
                    onPressIn={() => onTouch(true)}
                    onPressOut={() => onTouch(false)}
                    onPress={() => tap(i)}
                    style={{ flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: tight ? 38 : 44, alignItems: 'center', justifyContent: 'center', gap: 3 }}
                  >
                    {/* hidden inside the tab, not the tab itself: iOS gives no touches to a see-through view */}
                    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 3, opacity: byGlass ? 0 : 1 }}>
                      <TabFace face={{ name: ICONS[name], label: LABELS[name] }} on={on} tight={tight} testID={on ? 'tab-current-label' : 'tab-label'} onNameLayout={onNameLayout(i)}
                        icon={dark && !classic ? '#FFFFFF' /* by night the logos never change colour (owner) */ : on ? c.accent : c.textSecondary} color={on ? (dark && !classic ? '#FFFFFF' : c.accent) : dark && !classic ? '#EBEBEB' : c.textSecondary} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Surface>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

/**
 * Phase 19d: the bar's surface. Liquid: the floating glass capsule (Apple's Liquid Glass on iOS 26, Glass.tsx). Classic:
 * a solid bar across the bottom edge with a hairline on top; the home-indicator area is part of the bar.
 */
function Surface({ classic, clear, bottom, children }: { classic: boolean; clear: boolean; bottom: number; children: ReactNode }) {
  const { c } = useTheme();
  // Phase 19f: Clear is the same capsule in Apple's clear glass
  if (clear && !classic) return <GlassStage glass={<Glass clear testID="tab-clear" style={{ borderRadius: 999, height: 64 }} />}>{children}</GlassStage>;
  if (!classic) return <Glass style={{ borderRadius: 999, height: 64 }}>{children}</Glass>;
  return (
    <View testID="tab-classic" style={{ height: 64 + bottom, paddingBottom: bottom, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
      {children}
    </View>
  );
}
