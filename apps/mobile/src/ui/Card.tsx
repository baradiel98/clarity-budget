import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { T } from './Text';
import { space, useTheme } from './theme';

/** Phase 23: 18 pt bold, the text colour, sentence case. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <T variant="footnote" color="text" accessibilityRole="header" style={{ fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24, letterSpacing: -0.18, flexShrink: 1 }}>{children}</T>;
}
/** Phase 24 (the owner's choice, after Copilot's app): the white rounded box of a Card or a Group on the pale ground. */
export function useBox(): ViewStyle {
  const { c, scheme } = useTheme();
  return {
    backgroundColor: c.surface, borderRadius: 20, borderWidth: 1, borderColor: scheme === 'dark' ? c.border : 'rgba(16, 32, 72, 0.06)',
    ...(scheme === 'dark' ? {} : { shadowColor: '#102048', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 1 }),
  };
}
/** Phase 24: a section in its own box: a heading, then its content. */
export function Card({ title, right, children, style, testID }: { title?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const box = useBox();
  return (
    <View testID={testID} style={[box, { padding: 16 }, style]}>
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
