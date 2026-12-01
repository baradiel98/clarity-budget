import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { T } from './Text';
import { radius, space, useTheme } from './theme';

/**
 * Phase 11A (Budget First): a grouped list on the system grey ground: white (Light) or grey (Dim), radius 18, no
 * shadow; in OLED a near-black group with a hairline so it stays distinct on the true-black ground. Glass is reserved
 * for floating chrome. The title is a small uppercase section header.
 */
export const cardShadow = (_scheme: 'light' | 'dark', oled = false): ViewStyle => (oled ? { borderWidth: 1, borderColor: 'rgba(255,255,255,0.11)' } : {});

/** 13 pt, bold, uppercase, tertiary grey (the web's card-title / group-title). */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <T variant="footnote" color="textTertiary" accessibilityRole="header" style={{ fontFamily: 'Inter_700Bold', fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', flexShrink: 1 }}>{children}</T>;
}
export function Card({ title, right, children, style, testID }: { title?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const { c, scheme, oled } = useTheme();
  return (
    <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 18 }, cardShadow(scheme, oled), style]}>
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
