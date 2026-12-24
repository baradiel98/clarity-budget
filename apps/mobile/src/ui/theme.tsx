import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useColorScheme, type StyleProp, type TextStyle } from 'react-native';
import { DEFAULT_LOOK, fontFamily, fontSize, liquidDark, lookScheme, palettes, radius, space, type, type ColorScheme, type DarkStyle, type Look, type Palette } from '@clarity/design-system';

export interface Theme {
  c: ColorScheme;
  scheme: 'light' | 'dark';
  /** Phase 11A: the OLED dark style is on (true-black ground; groups get a hairline). */
  oled: boolean;
  /** Phase 27: the chosen colour's sky, sun and liquids (packages/design-system/src/looks.ts). */
  p: Palette;
  /** The main button and its text: the colour's own by day, white with dark text at night (as the web). */
  cta: string;
  ctaText: string;
  /** The five budget liquids for this theme, and the one for a budget that is over. */
  liquid: readonly string[];
  liquidOver: string;
  /** A quiet button, a switch's track: a clearer pane on the sky (solid under Reduce Transparency). */
  well: string;
  /** iOS Reduce Transparency: solid panels and no sky. */
  solid: boolean;
}

function themeOf(look: Look, scheme: 'light' | 'dark', darkStyle: DarkStyle | undefined, solid: boolean): Theme {
  const c = lookScheme(look, scheme === 'dark' ? (darkStyle === 'oled' ? 'oled' : 'dim') : 'light');
  const oled = scheme === 'dark' && darkStyle === 'oled', p = palettes[look], dark = scheme === 'dark';
  return {
    c, well: solid ? c.surfaceMuted : dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.5)', scheme, oled, p, solid,
    cta: dark ? '#FFFFFF' : p.cta, ctaText: dark ? '#14122A' : '#FFFFFF', liquid: dark ? liquidDark : p.liquid, liquidOver: dark ? '#8E1F2B' : '#FFB3AB',
  };
}

const Ctx = createContext<Theme>(themeOf(DEFAULT_LOOK, 'light', undefined, false));

/** Phase 27: `look` is the app's colour (Daybreak until another is chosen). Phase 11A: `darkStyle` picks the dark palette (Dim unless OLED); `scheme` stays light or dark for the rest of the UI. */
export function ThemeProvider({ preference, darkStyle, look = DEFAULT_LOOK, children }: { preference: 'system' | 'light' | 'dark'; darkStyle?: DarkStyle; look?: Look; children: ReactNode }) {
  const sys = useColorScheme();
  const scheme = preference === 'system' ? (sys === 'dark' ? 'dark' : 'light') : preference;
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceTransparencyEnabled?.().then((v) => { if (live && v) setSolid(true); }, () => undefined);
    const s = AccessibilityInfo.addEventListener?.('reduceTransparencyChanged', setSolid);
    return () => { live = false; s?.remove?.(); };
  }, []);
  const value = useMemo(() => themeOf(look, scheme, darkStyle, solid), [look, scheme, darkStyle, solid]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Phase 29: before a colour is chosen, the first screens wear the brand's blue (the website's starter page, daybreak.css). */
const BRAND = { sky: ['#CFE3FF', '#A9CDFF', '#93BDFF', '#BFE0FF', '#EAF3FF'], skyDark: ['#0D1030', '#1C3F9C', '#162C78', '#0D3B63', '#203A86'] } as const;
export function BrandTheme({ children }: { children: ReactNode }) {
  const t = useTheme();
  const value = useMemo<Theme>(() => {
    const dark = t.scheme === 'dark';
    return { ...t, p: { ...t.p, ...BRAND }, c: { ...t.c, accent: dark ? '#8FB2FF' : '#2559DB', accentText: dark ? '#0D1030' : '#FFFFFF' }, cta: '#2559DB', ctaText: '#FFFFFF' };
  }, [t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Phase 45: the six setup pages (the website's `.en`, entry.css): the brand's blue sky, ink words, white panes, and the
 * main button in ink by day and white at night. Shared parts (keypad, notes, errors) take these colours by themselves.
 */
export function EntryTheme({ children }: { children: ReactNode }) {
  const t = useTheme();
  const value = useMemo<Theme>(() => {
    const dark = t.scheme === 'dark', ink = dark ? '#FFFFFF' : '#101A3D', soft = t.solid ? ink : dark ? '#D9E2FF' : '#3A4672';
    const c: ColorScheme = { ...t.c, bg: dark ? '#0D1030' : '#CFE3FF', text: ink, textSecondary: soft, textTertiary: soft, accent: dark ? '#8FB2FF' : '#2559DB', accentText: dark ? '#0D1030' : '#FFFFFF', negative: dark ? '#FFB4AB' : '#A3201B',
      border: dark ? 'rgba(255, 255, 255, 0.17)' : 'rgba(16, 26, 61, 0.14)', surfacePressed: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(16, 26, 61, 0.08)' };
    return { ...t, p: { ...t.p, ...BRAND }, c, cta: dark ? '#FFFFFF' : '#101A3D', ctaText: dark ? '#101A3D' : '#FFFFFF' };
  }, [t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
/** On the sun, or on the moon: the words are always dark, whatever the theme. */
export function SunTheme({ children }: { children: ReactNode }) {
  const t = useTheme();
  const value = useMemo<Theme>(() => { const ink = t.scheme === 'dark' ? '#1D2340' : '#3A1720'; return { ...t, c: { ...t.c, text: ink, textSecondary: ink, textTertiary: ink, negative: '#8E1A16' } }; }, [t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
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
