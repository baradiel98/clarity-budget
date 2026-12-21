import { createContext, useContext, type ReactNode } from 'react';
import { Platform, StyleSheet, useColorScheme, type StyleProp, type TextStyle } from 'react-native';
import { darkScheme, fontFamily, fontSize, light, radius, space, type, type ColorScheme, type DarkStyle } from '@clarity/design-system';

export interface Theme {
  c: ColorScheme;
  scheme: 'light' | 'dark';
  /** Phase 11A: the OLED dark style is on (true-black ground; groups get a hairline). */
  oled: boolean;
}

const Ctx = createContext<Theme>({ c: light, scheme: 'light', oled: false });

/** Phase 11A: `darkStyle` picks the dark palette (Dim unless OLED); `scheme` stays light or dark for the rest of the UI. */
export function ThemeProvider({ preference, darkStyle, children }: { preference: 'system' | 'light' | 'dark'; darkStyle?: DarkStyle; children: ReactNode }) {
  const sys = useColorScheme();
  const scheme = preference === 'system' ? (sys === 'dark' ? 'dark' : 'light') : preference;
  return <Ctx.Provider value={{ c: scheme === 'dark' ? darkScheme(darkStyle) : light, scheme, oled: scheme === 'dark' && darkStyle === 'oled' }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const weightFont = (w: number) => (w >= 700 ? FONT.bold : w >= 600 ? FONT.semibold : w >= 500 ? FONT.medium : FONT.regular);

/**
 * Phase 12B (owner-approved): on iPhone the app uses the system rounded face (SF Pro Rounded) instead of Inter, at the
 * same weights a step heavier for figures (bold → 800). Android (and the web preview) keep Inter. Every Inter name the
 * app sets is mapped here, so screens keep writing `FONT.semibold`.
 */
export const ROUNDED = Platform.OS === 'ios';
const ROUNDED_WEIGHT: Record<string, TextStyle['fontWeight']> = { [FONT.regular]: '400', [FONT.medium]: '500', [FONT.semibold]: '600', [FONT.bold]: '800' };
export function font(name: string, rounded = ROUNDED): TextStyle {
  const w = ROUNDED_WEIGHT[name];
  return rounded && w ? { fontFamily: fontFamily.iosRounded, fontWeight: w } : { fontFamily: name };
}
/** A text style with any Inter face swapped for the rounded one on iPhone. */
export function withFont(style: StyleProp<TextStyle>, rounded = ROUNDED): TextStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  return typeof flat.fontFamily === 'string' && ROUNDED_WEIGHT[flat.fontFamily] ? { ...flat, ...font(flat.fontFamily, rounded) } : flat;
}

export { fontSize, radius, space, type };

/** `#RRGGBB` → `rgba(r, g, b, a)`. React Native has no CSS color-mix, so tints are computed here. */
export function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Opaque mix of `a` into `b` (p = share of `a`), matching CSS `color-mix(in srgb, a p%, b)`. */
export function mixHex(a: string, b: string, p: number): string {
  const ch = (h: string, i: number) => parseInt(h.replace('#', '').slice(i, i + 2), 16);
  return '#' + [0, 2, 4].map((i) => Math.round(ch(a, i) * p + ch(b, i) * (1 - p)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Phase 23: a screen's headline figure (Safe to Spend, Left to spend). */
export const HEADLINE = { fontSize: 52, lineHeight: 60, letterSpacing: -1.8, fontFamily: 'Inter_700Bold' } as const;
