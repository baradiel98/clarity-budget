import { router } from 'expo-router';
import { Ellipsis, MessageSquareText, Sparkles } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { DESTINATIONS, TERMS } from '@clarity/shared';
import { useDemoBanner } from '../state/demo';
import { reportScroll } from '../state/tabBar';
import { Glass } from './Glass';
import { T } from './Text';
import { space, useTheme } from './theme';

/** Phase 10L: the soft blue wash at the top of each page (as the web: wash colour into the background over 330 pt). */
export function Wash() {
  const { c, scheme } = useTheme();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 330 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={scheme === 'dark' ? '#14213A' : '#DCE7FB'} />
            <Stop offset="1" stopColor={c.bg} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#wash)" />
      </Svg>
    </View>
  );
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
    <View testID="demo-banner" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 14, paddingVertical: 8, paddingLeft: 14, paddingRight: 8 }}>
      <T variant="footnote" color="textSecondary" style={{ flex: 1 }}><T variant="footnote" color="warning" style={{ fontFamily: 'Inter_700Bold' }}>Sample data.</T> Fictional numbers for exploring; nothing here is saved.</T>
      {d.exit && (
        <Pressable accessibilityRole="button" onPress={d.exit} testID="demo-exit" style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
          <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>Exit demo</T>
        </Pressable>
      )}
    </View>
  );
}

/** Phase 10L: Ask Clarity, Clarity Capture and More as 44 pt glass circles at the top right (as on the web's phones). */
export function TopActions() {
  const { c } = useTheme();
  const btn = (label: string, path: string, icon: ReactNode, testID: string) => (
    <Pressable key={path} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(path as never)} testID={testID} hitSlop={4}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Glass style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>{icon}</Glass>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }} testID="top-actions">
      {btn(DESTINATIONS.ask.title, '/ask', <MessageSquareText size={19} color={c.text} />, 'top-ask')}
      {btn(DESTINATIONS.capture.title, '/capture', <Sparkles size={19} color={c.text} />, 'top-capture')}
      {btn(TERMS.tabs.more, '/settings', <Ellipsis size={19} color={c.text} />, 'top-more')}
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
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        {...(tabBar ? { onScroll: reportScroll } : {})}
        contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: insets.bottom + (tabBar ? 120 : 40), gap: space.lg }}
        {...rest}
      >
        <Wash />
        <DemoBanner />
        {tabBar && <TopActions />}
        {title && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: space.xs, marginTop: tabBar ? -4 : space.sm }}>
            <View style={{ flex: 1 }}>
              {kicker ? <T variant="callout" color="textTertiary" style={{ fontFamily: 'Inter_500Medium' }} testID="page-kicker">{kicker}</T> : null}
              <T variant="display" accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontFamily: 'Inter_700Bold', letterSpacing: -0.6 }}>{title}</T>
              {subtitle ? <T variant="callout" color="textSecondary">{subtitle}</T> : null}
            </View>
            {right}
          </View>
        )}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
