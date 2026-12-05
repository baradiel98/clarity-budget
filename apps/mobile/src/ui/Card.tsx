import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { T } from './Text';
import { radius, space, useTheme } from './theme';

/**
 * Phase 11A (Budget First): a grouped list on the ground. Phase 18 (the web's Phase 17 panels): 14 pt corners; in Light
 * no outline and one soft shadow; in Dim and OLED a hairline instead (shadows vanish on dark grounds). Glass is reserved
 * for floating chrome. The title is a small uppercase section header.
 */
export const cardShadow = (scheme: 'light' | 'dark', _oled = false, border = 'rgba(255,255,255,0.11)'): ViewStyle =>
  scheme === 'dark'
    ? { borderWidth: 1, borderColor: border }
    : { shadowColor: '#101828', shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 };

/** Phase 18 (the web's Phase 17 card-title / group-title): 15 pt semibold, the text colour, sentence case. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <T variant="footnote" color="text" accessibilityRole="header" style={{ fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, flexShrink: 1 }}>{children}</T>;
}
export function Card({ title, right, children, style, testID }: { title?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const { c, scheme, oled } = useTheme();
  return (
    <View testID={testID} style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 18 }, cardShadow(scheme, oled, c.border), style]}>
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
