import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { darkScheme, fontSize, light, radius, space, type, type ColorScheme, type DarkStyle } from '@clarity/design-system';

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
