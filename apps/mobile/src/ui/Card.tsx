import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { T } from './Text';
import { radius, space, useTheme } from './theme';

/**
 * Phase 10L (the web's 10I look): a white card, radius 22, with a soft shadow (flat in dark mode); glass is reserved for
 * floating chrome. The title is a small uppercase section header.
 */
export const cardShadow = (scheme: 'light' | 'dark'): ViewStyle => (scheme === 'dark'
  ? { borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }
  : { shadowColor: '#142850', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 });

/** 13 pt, bold, uppercase, tertiary grey (the web's card-title / group-title). */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <T variant="footnote" color="textTertiary" accessibilityRole="header" style={{ fontFamily: 'Inter_700Bold', fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', flexShrink: 1 }}>{children}</T>;
}
export function Card({ title, right, children, style, testID }: { title?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const { c, scheme } = useTheme();
  return (
    <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 18 }, cardShadow(scheme), style]}>
      {(title || right) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm, gap: 8 }}>
          {title ? <SectionTitle>{title}</SectionTitle> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.border, marginVertical: space.md }} />;
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'accent' | 'pos' | 'warn' | 'neg' }) {
  const { c } = useTheme();
  const map = {
    neutral: [c.surfaceMuted, 'textSecondary'],
    accent: [c.accentSoft, 'accent'],
    pos: [c.positiveSoft, 'positive'],
    warn: [c.warningSoft, 'warning'],
    neg: [c.negativeSoft, 'negative'],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <T variant="caption" color={fg}>{label}</T>
    </View>
  );
}
