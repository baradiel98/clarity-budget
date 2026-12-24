import * as Haptics from 'expo-haptics';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import type { Text as RNText } from 'react-native';
import { AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { tr } from '@clarity/shared';
import { Input } from '../ui/Field';
import { useDrawIn, useFollow } from '../ui/motion';
import { useSystemBack } from '../ui/systemBack';
import { NightStars, SunFill } from '../ui/Orb';
import { Sky } from '../ui/Sky';
import { T } from '../ui/Text';
import { EntryTheme, FONT, useTheme } from '../ui/theme';

/**
 * Phase 45: the six setup pages, as the website's (Phase 44, apps/web/src/styles/entry.css): the brand's blue sky, one sun
 * (the moon in dark) that holds what the page is about, and under it the ground, where the buttons are. On the phone the
 * main button stays at the bottom of the screen and the rest scrolls, as every step here always did.
 */
const STEPS = 6;

/** Colours of these pages that the shared theme has no name for. */
export function useEntry() {
  const { c, scheme, solid } = useTheme();
  const dark = scheme === 'dark';
  return {
    dark,
    pane: solid ? c.surface : dark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(255, 255, 255, 0.8)',
    paneLine: solid ? c.borderStrong : dark ? 'rgba(255, 255, 255, 0.19)' : '#FFFFFF',
    well: dark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(16, 26, 61, 0.055)',
    earth: dark ? '#10245F' : '#D8E8FF', earthLow: dark ? '#0B1A47' : '#C3DBFF', horizon: dark ? 'rgba(255, 255, 255, 0.25)' : '#FFFFFF',
  };
}

/** The screen without the phone's own bars. Short: an iPhone SE, for example. */
export const useShort = () => { const { height } = useWindowDimensions(), i = useSafeAreaInsets(); return height - i.top - i.bottom < 700; };
export const useGutter = () => (useWindowDimensions().width < 360 ? 18 : 24);
/** The same on a phone; on a tablet the page is a column of at most 560 in the middle, and only the sky and the ground go to the sides. */
export const useSide = () => { const { width } = useWindowDimensions(); return Math.max(useGutter(), (width - 560) / 2); };
/** Text set large in the phone's settings: a name and its value go under each other instead of side by side. */
export const useLargeText = () => useWindowDimensions().fontScale > 1.3;

interface PageProps { step: number; title: string; sub?: string | undefined; /** A long question: a little smaller, with its note. */ long?: boolean; onBack?: () => void; onSkip?: () => void; busy?: boolean; /** What stays at the bottom. */ foot: ReactNode; /** Why the button did not go on: over it, where it is always seen. */ error?: string | null; /** The ground already starts higher up the page (`Earth`). */ grounded?: boolean; children: ReactNode }
export const EntryPage = (p: PageProps) => <EntryTheme><Page {...p} /></EntryTheme>;

function Page({ step, title, sub, long, onBack, onSkip, busy, foot, error, grounded, children }: PageProps) {
  const { c } = useTheme();
  const e = useEntry(), pad = useSide(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  useSystemBack(onBack, busy);
  const size = long ? Math.max(24, Math.min(29, width * 0.067)) : Math.max(27, Math.min(33, width * 0.075));
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Sky stars={false} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: insets.top + 8, paddingHorizontal: pad, zIndex: 2 }}>
        <View style={{ flex: 1, minHeight: 44, alignItems: 'flex-start' }}>
          {onBack && (
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Back', 'Atrás')} onPress={onBack} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: e.pane, borderWidth: 1, borderColor: e.paneLine, opacity: pressed ? 0.7 : 1 })}>
              <ChevronLeft size={22} color={c.text} />
            </Pressable>
          )}
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={tr(`Step ${step} of ${STEPS}`, `Paso ${step} de ${STEPS}`)} testID="entry-step" style={{ flexDirection: 'row', gap: 7 }}>
          {Array.from({ length: STEPS }, (_, i) => <Dot key={i} now={i + 1 === step} done={i + 1 < step} />)}
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          {onSkip && (
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!busy }} disabled={busy} onPress={onSkip} hitSlop={{ left: 12, right: 8 }} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T maxFontSizeMultiplier={1.4} style={{ fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }}>{tr('Skip', 'Omitir')}</T>
            </Pressable>
          )}
        </View>
      </View>
      {/* each page is seen from its top, also when the one before was scrolled */}
      <ScrollView key={step} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ paddingHorizontal: pad, paddingTop: 16, gap: 8, zIndex: 2 }}>
          <Title size={size} follow={step > 1}>{title}</Title>
          {sub && <T color="textSecondary" style={long ? { fontSize: 15, lineHeight: 21 } : { fontSize: 17, lineHeight: 24 }}>{sub}</T>}
        </View>
        {children}
      </ScrollView>
      <View style={{ paddingHorizontal: pad, paddingTop: grounded ? 10 : 20, paddingBottom: insets.bottom + 14, backgroundColor: e.earth, borderTopWidth: grounded ? 0 : 1, borderTopColor: e.horizon }}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs><LinearGradient id={e.dark ? 'earthDark' : 'earth'} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={e.earth} /><Stop offset="1" stopColor={e.earthLow} /></LinearGradient></Defs>
          <Rect width="100%" height="100%" fill={`url(#${e.dark ? 'earthDark' : 'earth'})`} />
        </Svg>
        {!!error && <View style={{ paddingBottom: 12 }}><Trouble>{error}</Trouble></View>}
        {foot}
      </View>
    </KeyboardAvoidingView>
  );
}

/** A new page starts, for a screen reader, at its question: the button that was pressed stays where it is, so nothing else would tell. The first page starts in its field. */
function Title({ size, follow, children }: { size: number; follow: boolean; children: string }) {
  const ref = useRef<ComponentRef<typeof RNText>>(null);
  useEffect(() => {
    if (!follow) return;
    const t = setTimeout(() => { if (ref.current) AccessibilityInfo.sendAccessibilityEvent?.(ref.current, 'focus'); }, 350);
    return () => clearTimeout(t);
  }, [follow]);
  return <T ref={ref} accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ fontSize: size, lineHeight: size * 1.18, letterSpacing: size * -0.034, fontFamily: FONT.bold }}>{children}</T>;
}

function Dot({ now, done }: { now: boolean; done: boolean }) {
  const { c, scheme } = useTheme();
  const width = useFollow(now ? 26 : 8, { native: false });
  return <Animated.View style={{ width, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: done ? c.text : scheme === 'dark' ? 'rgba(255, 255, 255, 0.32)' : 'rgba(16, 26, 61, 0.25)' }}>{now && <SunFill stops={['#FFD08A', '#FFB47C', '#FF9A6E']} />}</Animated.View>;
}

/** The main button of a setup page. */
export function Go({ title, busy, disabled, onPress }: { title: string; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  const { c, cta, ctaText } = useTheme();
  const e = useEntry();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }} disabled={disabled || busy}
      onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      style={({ pressed }) => ({ minHeight: 58, borderRadius: 29, paddingHorizontal: 20, paddingVertical: 8, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: disabled ? e.pane : cta, borderWidth: 1, borderColor: disabled ? e.paneLine : 'transparent', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {busy && <ActivityIndicator color={ctaText} />}
      <T maxFontSizeMultiplier={1.4} style={{ fontSize: 18, lineHeight: 24, textAlign: 'center', fontFamily: FONT.semibold, color: disabled ? c.textSecondary : ctaText }}>{title}</T>
    </Pressable>
  );
}

/** What is between the words and the ground: the sun is cut off by the ground, never by the words above it. */
export function Horizon({ height, from = 'centre', children }: { height: number; from?: 'centre' | 'top' | 'bottom'; children?: ReactNode }) {
  const up = useDrawIn({ native: true }); // it rises once as the page opens
  return (
    <View pointerEvents="box-none" style={{ flexGrow: 1, minHeight: height + 70, marginTop: -70, paddingTop: 70, overflow: 'hidden' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 74, bottom: '24%' }}><NightStars /></View>
      <Animated.View pointerEvents="box-none" style={{ flexGrow: 1, alignItems: 'center', justifyContent: from === 'centre' ? 'center' : from === 'top' ? 'flex-start' : 'flex-end', opacity: up, transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }] }}>{children}</Animated.View>
    </View>
  );
}

/** What is asked above the sun. */
export const Body = ({ children }: { children: ReactNode }) => <View style={{ zIndex: 2, paddingHorizontal: useSide(), paddingTop: 18, gap: 14 }}>{children}</View>;

/** The ground, where it starts above the main button. */
export function Earth({ children, gap = 12 }: { children: ReactNode; gap?: number }) {
  const e = useEntry(), pad = useSide();
  return <View style={{ zIndex: 2, paddingHorizontal: pad, paddingTop: 18, gap, backgroundColor: e.earth, borderTopWidth: 1, borderTopColor: e.horizon }}>{children}</View>;
}

export function Pane({ children, style, testID }: { children: ReactNode; style?: ViewStyle; testID?: string }) {
  const e = useEntry();
  return <View testID={testID} style={[{ borderRadius: 28, paddingHorizontal: 18, paddingVertical: 2, backgroundColor: e.pane, borderWidth: 1, borderColor: e.paneLine }, style]}>{children}</View>;
}

/** One row of a pane; every row but the first has a line over it. */
export function Row({ first, children, style, testID }: { first?: boolean; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ minHeight: 56, paddingVertical: 8, justifyContent: 'center', gap: 4, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }, style]}>{children}</View>;
}

export const Words = ({ children, soft, ...rest }: { children: ReactNode; soft?: boolean; testID?: string }) => <T color={soft ? 'textSecondary' : 'text'} style={soft ? { fontSize: 14, lineHeight: 19 } : { fontSize: 17, lineHeight: 23 }} {...rest}>{children}</T>;
/** What is wrong, said aloud too: an iPhone does not read an alert by itself. `quiet` while something is still being typed. */
export function Trouble({ children, quiet }: { children: string; quiet?: boolean }) {
  useEffect(() => { if (!quiet) AccessibilityInfo.announceForAccessibility(children); }, [children, quiet]);
  return <T color="negative" accessibilityRole="alert" style={{ fontSize: 15, lineHeight: 21, fontFamily: FONT.semibold }}>{children}</T>;
}

/** A field on a pane. The ring around it is the focus. */
export function PaneInput({ style, invalid, onFocus, onBlur, ...rest }: ComponentProps<typeof Input>) {
  const { c } = useTheme();
  const e = useEntry();
  const [on, setOn] = useState(false);
  return <Input {...rest} onFocus={(x) => { setOn(true); onFocus?.(x); }} onBlur={(x) => { setOn(false); onBlur?.(x); }} style={[{ minHeight: 44, borderRadius: 12, borderWidth: 2, borderColor: on ? c.accent : invalid ? c.negative : 'transparent', backgroundColor: e.well, paddingHorizontal: 10, fontSize: 17, fontFamily: FONT.semibold }, style]} />;
}

/** The name on the left, what is typed on the right, and any note under both. */
export function FieldRow({ label, hint, first, children, note }: { label: string; hint?: string; first?: boolean; children: ReactNode; note?: ReactNode }) {
  return (
    <Row first={first}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><View style={{ flex: 1 }}><Words>{label}</Words></View><View style={{ width: 138 }}>{children}</View></View>
      {note}
      {hint && <Words soft>{hint}</Words>}
    </Row>
  );
}

export function SwitchRow({ label, hint, value, onChange, first }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; first?: boolean }) {
  const { c, scheme } = useTheme();
  const at = useFollow(value ? 20 : 0, { native: true, duration: 200 });
  const dark = scheme === 'dark';
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => { void Haptics.selectionAsync(); onChange(!value); }}
      style={{ minHeight: 56, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ flex: 1, gap: 2 }}><Words>{label}</Words>{hint && <Words soft>{hint}</Words>}</View>
      <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: value ? (dark ? '#6E99FF' : '#101A3D') : dark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(16, 26, 61, 0.28)' }}>
        <Animated.View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', transform: [{ translateX: at }] }} />
      </View>
    </Pressable>
  );
}

/** A choice; the chosen one is lit by the sun. */
export function SunChip({ label, on, onPress, radio, onPane = true, style }: { label: string; on?: boolean; onPress: () => void; radio?: boolean; onPane?: boolean; style?: ViewStyle }) {
  const e = useEntry();
  return (
    <Pressable accessibilityRole={radio ? 'radio' : 'button'} accessibilityState={radio ? { checked: !!on } : { selected: !!on }} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={[{ minHeight: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 13, justifyContent: 'center', overflow: 'hidden', backgroundColor: onPane ? e.well : e.pane, borderWidth: 1, borderColor: onPane || on ? 'transparent' : e.paneLine }, style]}>
      {on && <SunFill />}
      <T maxFontSizeMultiplier={1.5} numberOfLines={radio ? 2 : 1} style={{ fontSize: radio ? 14 : 15, lineHeight: 20, textAlign: 'center', fontFamily: FONT.semibold, ...(on ? { color: '#3A1720' } : {}) }}>{label}</T>
    </Pressable>
  );
}

/** How large an amount can be and still fit in `room` points: digits and $ count as one, a comma, a point or a sign as about half. */
export const fitAmount = (text: string, room: number, big = 62) => Math.floor(Math.min(big, room / (Math.max(3.5, [...text].reduce((n, ch) => n + (/[\d$]/.test(ch) ? 1 : 0.55), 0)) * 0.61)));
