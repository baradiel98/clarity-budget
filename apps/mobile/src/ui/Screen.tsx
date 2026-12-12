import { router } from 'expo-router';
import { Ellipsis, Menu, MessageSquareText, Sparkles } from 'lucide-react-native';
import { useMemo, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf } from '@clarity/data';
import { DESTINATIONS, TERMS, tr } from '@clarity/shared';
import { useDemoBanner } from '../state/demo';
import { reportScroll } from '../state/tabBar';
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
 * The top of each tab page. Phase 19d (Settings → Preferences → Bar style):
 * - Liquid (default, the iOS 26 arrangement): More is a round glass button on the left (a menu icon); Ask Clarity and
 *   Clarity Capture share one glass pill on the right. On iOS 26 the glass is Apple's own (Glass.tsx).
 * - Clear (Phase 19f): the Liquid arrangement in Apple's clear glass.
 * - Classic: the app name on the left; Ask, Capture and More as plain 44 pt icon buttons on the right, no glass.
 */
export function TopActions() {
  const { c } = useTheme();
  const bars = barStyleOf(useData().settings);
  const press = (label: string, path: string, icon: ReactNode, testID: string, style?: object) => (
    <Pressable key={path} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(path as never)} testID={testID} hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, ...style })}>
      {icon}
    </Pressable>
  );
  if (bars === 'classic') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }} testID="top-actions">
        <T testID="top-name" style={{ fontFamily: 'Inter_700Bold', fontSize: 20, lineHeight: 26 }} accessibilityRole="header">{TERMS.appName}</T>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {press(DESTINATIONS.ask.title, '/ask', <MessageSquareText size={20} color={c.text} />, 'top-ask')}
          {press(DESTINATIONS.capture.title, '/capture', <Sparkles size={20} color={c.text} />, 'top-capture')}
          {press(TERMS.tabs.more, '/settings', <Ellipsis size={20} color={c.text} />, 'top-more')}
        </View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} testID="top-actions">
      <Glass clear={bars === 'clear'} style={{ width: 46, height: 46, borderRadius: 23 }}>
        {press(TERMS.tabs.more, '/settings', <Menu size={20} color={c.text} />, 'top-more', { width: 44, height: 44 })}
      </Glass>
      <Glass clear={bars === 'clear'} style={{ height: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }} testID="top-pill">
        {press(DESTINATIONS.ask.title, '/ask', <MessageSquareText size={19} color={c.text} />, 'top-ask')}
        {press(DESTINATIONS.capture.title, '/capture', <Sparkles size={19} color={c.text} />, 'top-capture')}
      </Glass>
    </View>
  );
}

/**
 * Scrollable page: the wash, the date (kicker) above a left-aligned title, safe areas and room for the floating tab bar.
 * Tab pages (`tabBar`) show the top actions and report their scrolling so the tab bar can slide away.
 */
export function Screen({ title, subtitle, kicker, right, children, tabBar = true, ...rest }: ScrollViewProps & { title?: string; subtitle?: string; kicker?: string; right?: ReactNode; children: ReactNode; tabBar?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const reveal = useMemo(createReveal, []); // Phase 21c: charts start their animation as they scroll into view
  return (
    <RevealContext.Provider value={reveal}>
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => { if (tabBar) reportScroll(e); reveal.notify(); }}
        onMomentumScrollEnd={reveal.notify}
        contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: insets.bottom + (tabBar ? 170 : 40), gap: space.lg }}
        {...rest}
      >
        <Wash />
        <DemoBanner />
        {tabBar && <TopActions />}
        {title && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: space.xs, marginTop: tabBar ? -4 : space.sm }}>
            <View style={{ flex: 1 }}>
              {kicker ? <T variant="callout" color="textTertiary" style={{ fontFamily: 'Inter_500Medium' }} testID="page-kicker">{kicker}</T> : null}
              <T variant="display" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, fontFamily: 'Inter_700Bold', letterSpacing: -0.56 }}>{title}</T>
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
