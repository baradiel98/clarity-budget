import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Menu, MessageSquareText, Plus, Sparkles } from 'lucide-react-native';
import { useMemo, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, useWindowDimensions, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf } from '@clarity/data';
import { DESTINATIONS, TERMS, tr } from '@clarity/shared';
import { useDemoBanner } from '../state/demo';
import { reportScroll } from '../state/tabBar';
import { setAddPrefill } from '../state/nav';
import { useData } from '../state/session';
import { Glass } from './Glass';
import { createReveal, RevealContext } from './motion';
import { T } from './Text';
import { space, useTheme } from './theme';

/** Phase 10L's blue wash at the top of each page. Phase 11A (Budget First): the ground is plain system grey, so it draws nothing. */
export function Wash() {
  return null;
}

/**
 * Phase 10L fix: the sample-data note as a banner at the top of the page (as the web), scrolling with it, so it never
 * covers the content; Exit demo leaves the sample.
 */
export function DemoBanner() {
  const { c } = useTheme();
  const d = useDemoBanner();
  if (!d.on) return null;
  return (
    // Phase 18 (the web's Phase 17 note): one compact line in a pill
    <View testID="demo-banner" style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 999, borderWidth: 1, borderColor: c.border, paddingVertical: 2, paddingLeft: 14, paddingRight: 2 }}>
      <T variant="footnote" color="textSecondary" style={{ flexShrink: 1 }}><T variant="footnote" color="warning" style={{ fontFamily: 'Inter_700Bold' }}>{tr('Sample data.', 'Datos de ejemplo.')}</T> {tr('Nothing is saved.', 'No se guarda nada.')}</T>
      {d.exit && (
        <Pressable accessibilityRole="button" onPress={d.exit} testID="demo-exit" style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
          <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{tr('Exit demo', 'Salir del ejemplo')}</T>
        </Pressable>
      )}
    </View>
  );
}

/**
 * The header of each tab page. It stays at the top while the page scrolls, so Add is always one tap away (Phase 23: Add
 * moved here from above the tab bar). Settings → Preferences → Bar style:
 * - Classic (default): this screen's title on the left; Ask, More and Add on the right, no glass. Capture is under More.
 * - Liquid / Clear: More in round glass on the left; Ask and Capture in one glass pill, then Add; the title is in the page.
 */
export function TopActions({ title }: { title?: string }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const tight = useWindowDimensions().width < 360;
  const bars = barStyleOf(useData().settings);
  const frame = { flexDirection: 'row', alignItems: 'center', paddingTop: insets.top + space.sm, paddingBottom: space.sm, paddingHorizontal: space.lg, backgroundColor: c.bg } as const;
  const add = (
    <Pressable accessibilityRole="button" accessibilityLabel={TERMS.addTransaction} testID="top-add" hitSlop={4}
      onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); setAddPrefill(null); router.push('/add'); }}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, marginLeft: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: c.text, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <Plus size={24} color={c.bg} strokeWidth={2.4} />
    </Pressable>
  );
  const press = (label: string, path: string, icon: ReactNode, testID: string, style?: object) => (
    <Pressable key={path} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(path as never)} testID={testID} hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, ...style })}>
      {icon}
    </Pressable>
  );
  if (bars === 'classic') {
    return (
      <View style={frame} testID="top-actions">
        <T testID="top-name" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2} style={{ flex: 1, fontFamily: 'Inter_700Bold', fontSize: tight ? 18 : 24, lineHeight: 30, letterSpacing: -0.48 }}>{title ?? TERMS.appName}</T>
        {press(DESTINATIONS.ask.title, '/ask', <MessageSquareText size={22} color={c.text} />, 'top-ask')}
        {press(TERMS.tabs.more, '/settings', <Menu size={22} color={c.text} />, 'top-more')}
        {add}
      </View>
    );
  }
  return (
    <View style={frame} testID="top-actions">
      <Glass clear={bars === 'clear'} style={{ width: 46, height: 46, borderRadius: 23 }}>
        {press(TERMS.tabs.more, '/settings', <Menu size={20} color={c.text} />, 'top-more', { width: 44, height: 44 })}
      </Glass>
      <View style={{ flex: 1 }} />
      <Glass clear={bars === 'clear'} style={{ height: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }} testID="top-pill">
        {press(DESTINATIONS.ask.title, '/ask', <MessageSquareText size={19} color={c.text} />, 'top-ask')}
        {press(DESTINATIONS.capture.title, '/capture', <Sparkles size={19} color={c.text} />, 'top-capture')}
      </Glass>
      {add}
    </View>
  );
}

/**
 * Scrollable page: a left-aligned title, safe areas and room for the tab bar. Tab pages (`tabBar`) keep the header above
 * the scrolling part and report their scrolling so a glass tab bar can slide away. Classic's header shows the title.
 */
export function Screen({ title, subtitle, right, children, tabBar = true, ...rest }: ScrollViewProps & { title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; tabBar?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const inHeader = barStyleOf(useData().settings) === 'classic' && tabBar;
  const reveal = useMemo(createReveal, []); // Phase 21c: charts start their animation as they scroll into view
  return (
    <RevealContext.Provider value={reveal}>
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {tabBar && <TopActions title={title} />}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => { if (tabBar) reportScroll(e); reveal.notify(); }}
        onMomentumScrollEnd={reveal.notify}
        contentContainerStyle={{ paddingTop: tabBar ? space.xs : insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: insets.bottom + (tabBar ? 100 : 40), gap: tabBar ? 26 : space.xl }}
        {...rest}
      >
        <Wash />
        <DemoBanner />
        {title && (!inHeader || subtitle || right) && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: tabBar ? 0 : space.sm }}>
            <View style={{ flex: 1 }}>
              {!inHeader && <T variant="display" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold', letterSpacing: -0.48 }}>{title}</T>}
              {subtitle ? <T variant="callout" color="textSecondary">{subtitle}</T> : null}
            </View>
            {right}
          </View>
        )}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
    </RevealContext.Provider>
  );
}
