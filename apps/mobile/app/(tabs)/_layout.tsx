import { Tabs, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CalendarRange, House, PieChart, Plus, ReceiptText } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TERMS } from '@clarity/shared';
import { setAddPrefill } from '../../src/state/nav';
import { useSession } from '../../src/state/session';
import { nearestTab, tabBar, useTabBarHidden } from '../../src/state/tabBar';
import { Glass } from '../../src/ui/Glass';
import { T } from '../../src/ui/Text';
import { rgba, useTheme } from '../../src/ui/theme';

/**
 * Phase 10L (the web's 10I/10J phone bar): Home, Transactions, Budget and Planning in a glass capsule with a lighter
 * lens on the current tab, and the Add button beside it. More is a top-right button on each tab page; its screen is
 * still a tab route (`settings`), so it keeps the bar but has no tab of its own.
 */
const ORDER = ['index', 'transactions', 'budget', 'planning'] as const;
const ICONS = { index: House, transactions: ReceiptText, budget: PieChart, planning: CalendarRange } as const;
const LABELS = { index: TERMS.tabs.home, transactions: TERMS.tabs.transactions, budget: 'Budget', planning: TERMS.tabs.planning } as const;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="transactions" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="planning" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

type Rect = { x: number; w: number };

/**
 * The capsule: tap a tab, or press and slide left or right to move the lens and let go to open the tab under it.
 * Scrolling down slides the tabs away (state/tabBar.ts); Add never hides. With a screen reader on, the tabs never hide;
 * with Reduce Motion, nothing animates.
 */
export function GlassTabBar({ state, navigateToTab }: { state: { index: number; routes: { key: string; name: string }[] }; navigateToTab: (routeKey: string) => void }) {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const s = useSession();
  const demo = s.phase.kind === 'ready' && s.phase.demo;
  const hiddenByScroll = useTabBarHidden();
  const [reader, setReader] = useState(false);
  const [still, setStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled?.().then(setReader);
    void AccessibilityInfo.isReduceMotionEnabled?.().then(setStill);
    const a = AccessibilityInfo.addEventListener?.('screenReaderChanged', setReader);
    const b = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setStill);
    return () => { a?.remove?.(); b?.remove?.(); };
  }, []);
  const hidden = hiddenByScroll && !reader;

  const routes = ORDER.map((name) => state.routes.find((r) => r.name === name)).filter((r): r is { key: string; name: string } => !!r);
  const current = state.routes[state.index]?.name;
  const active = routes.findIndex((r) => r.name === current); // -1 on More: no lens
  useEffect(() => { tabBar.show(); }, [state.index]); // a page change brings the tabs back

  // the lens: measured tab rectangles; it sits on the current tab, or follows the finger while dragging
  const rects = useRef<Rect[]>([]);
  const [measured, setMeasured] = useState(0);
  const lensX = useRef(new Animated.Value(0)).current;
  const [lensW, setLensW] = useState(0);
  const [dragging, setDragging] = useState(false);
  // the capsule starts 12 pt from the screen edge, inside a 1 pt glass border; tab rectangles are measured in its row
  const BAR_LEFT = 13;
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
    onPanResponderGrant: () => { setDragging(true); },
    onPanResponderMove: (_e, g) => {
      const tabs = rects.current; if (!tabs.length) return;
      const x = g.moveX - BAR_LEFT;
      const w = tabs[nearestTab(x, tabs)]!.w;
      lensX.setValue(Math.max(tabs[0]!.x, Math.min(x - w / 2, tabs[tabs.length - 1]!.x)));
    },
    onPanResponderRelease: (_e, g) => { setDragging(false); pickRef.current(nearestTab(g.moveX - BAR_LEFT, rects.current)); },
    onPanResponderTerminate: () => { setDragging(false); },
  })).current;
  const pickRef = useRef(pick);
  pickRef.current = pick;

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
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 12) }}>
      {demo && (
        // the sample-data note slides away with the tabs (it would otherwise sit over the page while scrolling)
        <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={{ alignSelf: 'center', opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
          <Pressable onPress={s.exitDemo} accessibilityRole="button" testID="demo-pill" style={{ marginBottom: 8, backgroundColor: c.warningSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            <T variant="caption" color="warning">Sample data: nothing is saved · Tap to exit</T>
          </Pressable>
        </Animated.View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} pointerEvents="box-none">
        <Animated.View
          testID="tab-capsule"
          pointerEvents={hidden ? 'none' : 'auto'}
          accessibilityElementsHidden={hidden}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          style={{ flex: 1, opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 110] }) }] }}
        >
          <Glass style={{ borderRadius: 22, height: 64 }}>
            <View {...pan.panHandlers} style={{ flex: 1, flexDirection: 'row', alignItems: 'stretch', padding: 5 }} accessibilityRole="tablist">
              {active >= 0 && lensW > 0 && (
                <Animated.View pointerEvents="none" testID="tab-lens"
                  style={{ position: 'absolute', top: 5, bottom: 5, left: 0, width: lensW, borderRadius: 17, backgroundColor: rgba(scheme === 'dark' ? '#6EA4FF' : '#1D63D8', scheme === 'dark' ? 0.18 : 0.12), borderWidth: 1, borderColor: scheme === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.6)', transform: [{ translateX: lensX }, { scale: dragging ? 1.06 : 1 }] }} />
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
                    style={{ flexGrow: 1, flexShrink: 0, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', gap: 2 }}
                  >
                    <Icon size={22} color={on ? c.accent : c.textTertiary} strokeWidth={on ? 2.2 : 1.8} />
                    <T variant="caption" color={on ? 'accent' : 'textTertiary'} maxFontSizeMultiplier={1.2} style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12 }}>{LABELS[name]}</T>
                  </Pressable>
                );
              })}
            </View>
          </Glass>
        </Animated.View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={TERMS.addTransaction}
          onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); setAddPrefill(null); router.push('/add'); }}
          style={({ pressed }) => ({ width: 58, height: 58, borderRadius: 19, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }],
            shadowColor: c.accent, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6 })}
        >
          <Plus size={28} color={c.accentText} strokeWidth={2.4} />
        </Pressable>
      </View>
    </View>
  );
}
