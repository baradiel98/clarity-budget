import { Tabs, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { BarChart3, CalendarRange, House, PieChart, ReceiptText } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf } from '@clarity/data';
import { DESTINATIONS, TERMS } from '@clarity/shared';
import { takeReturnPath } from '../../src/state/language';
import { demoBanner } from '../../src/state/demo';
import { useData, useSession } from '../../src/state/session';
import { nearestTab, tabBar, useTabBarHidden } from '../../src/state/tabBar';
import { Glass } from '../../src/ui/Glass';
import { T } from '../../src/ui/Text';
import { mixHex, rgba, useTheme } from '../../src/ui/theme';

/**
 * Phase 23 (direction A, the owner's choice): a solid bar across the bottom edge with all five names, the current one
 * bold and blue; it never hides. Liquid and Clear (Settings → Preferences → Bar style) keep the floating glass capsule
 * with its lens, which slides away on scroll down. Add is in the header (Screen.tsx), and More opens `settings`, still
 * a tab route so it keeps the bar.
 */
const ORDER = ['index', 'transactions', 'budget', 'planning', 'reports'] as const; // Phase 11A: Reports is a tab (owner)
const ICONS = { index: House, transactions: ReceiptText, budget: PieChart, planning: CalendarRange, reports: BarChart3 } as const;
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

/**
 * The capsule: tap a tab, or press and slide left or right to move the lens and let go to open the tab under it.
 * In glass, scrolling down slides the tabs away (state/tabBar.ts). With a screen reader on, the tabs never hide;
 * with Reduce Motion, nothing animates.
 */
export function GlassTabBar({ state, navigateToTab }: { state: { index: number; routes: { key: string; name: string }[] }; navigateToTab: (routeKey: string) => void }) {
  const { c, scheme } = useTheme();
  const dark = scheme === 'dark';
  const insets = useSafeAreaInsets();
  const tight = useWindowDimensions().width < 360; // the smallest phones: long names (Spanish) sit closer together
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

  const routes = ORDER.map((name) => state.routes.find((r) => r.name === name)).filter((r): r is { key: string; name: string } => !!r);
  const current = state.routes[state.index]?.name;
  const active = routes.findIndex((r) => r.name === current); // -1 on More: no lens
  useEffect(() => { tabBar.show(); }, [state.index]); // a page change brings the tabs back

  // the lens: measured tab rectangles; it sits on the current tab, or follows the finger while dragging
  const rects = useRef<Rect[]>([]);
  const [measured, setMeasured] = useState(0);
  const lensX = useRef(new Animated.Value(0)).current;
  const [lensW, setLensW] = useState(0);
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
    setLensW(r.w);
    if (animate && !still) Animated.spring(lensX, { toValue: r.x, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
    else lensX.setValue(r.x);
  };
  useEffect(() => { if (active >= 0) place(rects.current[active], true); }, [active, measured]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (i: number) => { const r = routes[i]; if (r) { void Haptics.selectionAsync(); navigateToTab(r.key); } };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { growRef.current(DRAG_SCALE); },
    onPanResponderMove: (_e, g) => {
      const tabs = rects.current; if (!tabs.length) return;
      const x = g.moveX - BAR_LEFT;
      const w = tabs[nearestTab(x, tabs)]!.w;
      lensX.setValue(Math.max(tabs[0]!.x, Math.min(x - w / 2, tabs[tabs.length - 1]!.x)));
    },
    onPanResponderRelease: (_e, g) => { growRef.current(1); pickRef.current(nearestTab(g.moveX - BAR_LEFT, rects.current)); },
    onPanResponderTerminate: () => { growRef.current(1); },
  })).current;
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const DRAG_SCALE = bars === 'clear' ? 1.12 : 1.06;
  const growRef = useRef(grow);
  growRef.current = grow;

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
          <Surface classic={classic} clear={bars === 'clear'} bottom={insets.bottom}>
            <View {...pan.panHandlers} style={{ flex: 1, flexDirection: 'row', alignItems: 'stretch', paddingVertical: 6, paddingHorizontal: tight ? (classic ? 0 : 6) : 4 }} accessibilityRole="tablist">
              {active >= 0 && lensW > 0 && (
                <Animated.View pointerEvents="none" testID="tab-lens"
                  style={{ position: 'absolute', top: 6, bottom: 6, left: 0, width: lensW, borderRadius: 999,
                    // Phase 19f: Clear in dark has a dark lens with a light rim (owner's iOS 26 reference). Phase 19j (owner's two
                    // references: "the chosen one to be seen at least a bit"): Clear's lens is a near-black pill in dark (72 %)
                    // and a 14 % accent pill in light, so the chosen tab reads at a glance.
                    backgroundColor: classic ? (dragging ? c.accentSoft : 'transparent') : // Classic: only while a finger slides along the bar
                       dark ? (bars === 'clear' ? 'rgba(0,0,0,0.72)' : 'rgba(255,255,255,0.14)') : bars === 'clear' ? rgba(c.accent, 0.14) : mixHex(c.accent, '#FFFFFF', 0.08),
                    borderWidth: classic ? 0 : 1, borderColor: dark ? (bars === 'clear' ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.10)') : bars === 'clear' ? rgba(c.accent, 0.18) : 'rgba(255,255,255,0.8)',
                    shadowColor: c.accent, shadowOpacity: dark || classic || bars === 'clear' ? 0 : 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
                    // Phase 19i: while dragging it keeps its resting look (no glossy bubble) and only grows, eased
                    transform: [{ translateX: lensX }, { scale: lensScale }] }} />
              )}
              {routes.map((r, i) => {
                const name = r.name as keyof typeof ICONS;
                const Icon = ICONS[name];
                const on = i === active;
                return (
                  <Pressable
                    key={r.key}
                    onLayout={onTabLayout(i)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={LABELS[name]}
                    onPress={() => pick(i)}
                    style={{ flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: tight ? 38 : 44, alignItems: 'center', justifyContent: 'center', gap: 3 }}
                  >
                    <Icon size={24} color={on ? c.accent : dark && !classic ? '#EBEBEB' : c.textSecondary} strokeWidth={on ? 2.2 : 1.8} />
                    {/* Phase 23 (the web's 18c): every tab shows its name, 12 pt; the tab's own label speaks it */}
                    <T testID={on ? 'tab-current-label' : 'tab-label'} variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.9} maxFontSizeMultiplier={1.1} importantForAccessibility="no" accessibilityElementsHidden
                      style={{ fontFamily: on ? 'Inter_700Bold' : 'Inter_500Medium', fontSize: 12, lineHeight: 15, letterSpacing: tight ? -0.4 : 0, color: on ? (dark && !classic ? '#FFFFFF' : c.accent) : dark && !classic ? '#EBEBEB' : c.textSecondary }}>{LABELS[name]}</T>
                  </Pressable>
                );
              })}
            </View>
          </Surface>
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
  if (!classic) return <Glass clear={clear} testID={clear ? 'tab-clear' : undefined} style={{ borderRadius: 999, height: 64 }}>{children}</Glass>;
  return (
    <View testID="tab-classic" style={{ height: 64 + bottom, paddingBottom: bottom, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
      {children}
    </View>
  );
}
