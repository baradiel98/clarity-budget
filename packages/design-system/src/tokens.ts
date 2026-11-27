/**
 * Clarity design tokens — the single source for both apps.
 * Web consumes the generated CSS variables (apps/web/src/styles/tokens.css);
 * mobile imports these objects directly into StyleSheets.
 *
 * Principles: cool blue-tinted neutrals, navy text, one blue accent, semantic colors used sparingly,
 * glass only for floating chrome (navigation, sheets, toasts), solid surfaces for data. V1 foundation: three clearly
 * distinct text greys (about 15:1, 9:1 and 5:1 on the card surface), a six-size type scale, three radius roles, and
 * no gradients or glows on content. Phase 10A (readability first, see docs/design-language.md): a 13 px floor, 16 px
 * body, greys of about 15:1, 9:1 and 6.8:1 on the card surface, cards without resting shadows.
 */

export interface ColorScheme {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceMuted: string;
  surfacePressed: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentText: string; // text on accent fill
  accentSoft: string;
  /** Phase 10C: the brand surface (desktop sidebar, screen headers) and the text on it. */
  brand: string;
  onBrand: string;
  onBrandMuted: string;
  /** Fills on the brand surface that mean "over" or "short" (bars, icons; large figures only). */
  onBrandNegative: string;
  positive: string;
  positiveSoft: string;
  warning: string;
  warningSoft: string;
  negative: string;
  negativeSoft: string;
  focus: string;
  glassFill: string;
  glassBorder: string;
  glassShadow: string;
  overlay: string;
  chartLine: string;
  chartFill: string;
  chartGrid: string;
  chartNeutral: string;
  /** Fills only (bars, markers), never text: brighter than `positive`. */
  chartPositive: string;
  shadowSm: string;
  shadowMd: string;
}

export const light: ColorScheme = {
  bg: '#EDF0F4', // Phase 10D: a soft neutral ground; white groups sit on it without borders
  bgElevated: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F4F8',
  surfacePressed: '#E2E9F4',
  text: '#12263F',
  textSecondary: '#3A4A60',
  textTertiary: '#4E5C71', // Phase 10A: 6.8:1 on surface, 6.3:1 on bg (was #5E6C80, 4.9:1 on bg)
  border: 'rgba(16, 28, 48, 0.07)',
  borderStrong: 'rgba(16, 28, 48, 0.14)',
  accent: '#2559DB',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(37, 89, 219, 0.08)',
  brand: '#1E47B5', // white 8.0:1; onBrandMuted 5.7:1
  onBrand: '#FFFFFF',
  onBrandMuted: '#D2DAF0',
  onBrandNegative: '#FFA39A', // 4.2:1 on brand: fills and large figures only
  positive: '#0E7A45',
  positiveSoft: 'rgba(14, 160, 90, 0.10)',
  warning: '#B04A07',
  warningSoft: 'rgba(234, 120, 20, 0.12)',
  negative: '#CC2A22',
  negativeSoft: 'rgba(225, 45, 35, 0.08)',
  focus: '#3B7BF6',
  glassFill: 'rgba(248, 251, 255, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.8)',
  glassShadow: '0 12px 40px rgba(30, 70, 140, 0.12), 0 1px 3px rgba(18, 38, 63, 0.06)',
  overlay: 'rgba(12, 24, 44, 0.32)',
  chartLine: '#2559DB',
  chartFill: 'rgba(59, 123, 246, 0.14)',
  chartGrid: 'rgba(18, 38, 63, 0.07)',
  chartNeutral: '#94A3B8',
  chartPositive: '#1FAF62',
  shadowSm: '0 1px 2px rgba(18, 38, 63, 0.04), 0 2px 10px rgba(40, 90, 180, 0.04)',
  shadowMd: '0 1px 3px rgba(18, 38, 63, 0.05), 0 10px 30px rgba(40, 90, 180, 0.08)',
};

export const dark: ColorScheme = {
  bg: '#0A0D13',
  bgElevated: '#11161F',
  surface: '#141922',
  surfaceMuted: '#1C2330',
  surfacePressed: '#232D40',
  text: '#EEF3FB',
  textSecondary: '#B8C3D5',
  textTertiary: '#9AA7BC', // Phase 10A: 7.2:1 on surface (was #8593A9, 5.6:1)
  border: 'rgba(200, 220, 255, 0.08)',
  borderStrong: 'rgba(200, 220, 255, 0.15)',
  accent: '#79A6FF',
  accentText: '#06173A',
  accentSoft: 'rgba(121, 166, 255, 0.13)',
  brand: '#17337A', // text 10.5:1; onBrandMuted 7.3:1
  onBrand: '#EEF3FB',
  onBrandMuted: '#C3CDE1',
  onBrandNegative: '#FFA39A', // 6.1:1 on brand
  positive: '#4FD394',
  positiveSoft: 'rgba(79, 211, 148, 0.12)',
  warning: '#F6B35C',
  warningSoft: 'rgba(246, 179, 92, 0.13)',
  negative: '#FF8A80',
  negativeSoft: 'rgba(255, 138, 128, 0.12)',
  focus: '#8FB5FF',
  glassFill: 'rgba(19, 26, 39, 0.72)',
  glassBorder: 'rgba(200, 220, 255, 0.09)',
  glassShadow: '0 12px 40px rgba(0, 0, 0, 0.5), 0 1px 0 rgba(200, 220, 255, 0.04) inset',
  overlay: 'rgba(2, 6, 14, 0.6)',
  chartLine: '#79A6FF',
  chartFill: 'rgba(121, 166, 255, 0.16)',
  chartGrid: 'rgba(200, 220, 255, 0.07)',
  chartNeutral: '#6B7A92',
  chartPositive: '#4FD394',
  shadowSm: '0 1px 2px rgba(0, 0, 0, 0.3)',
  shadowMd: '0 1px 2px rgba(0, 0, 0, 0.3), 0 10px 30px rgba(0, 0, 0, 0.32)',
};

export const fontFamily = {
  sans: 'Inter',
  /** San Francisco on Apple devices; self-hosted Inter everywhere else. */
  /** Phase 10D: Manrope everywhere on the web (the brand typeface); the native app keeps the system face via `sans`. */
  webStack: "'Manrope Variable', 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
} as const;

/**
 * Type sizes (px). Phase 10A (readability first): nothing below 13 px; body 16; secondary and explanatory text 14;
 * section titles 18; key secondary figures 24; page titles 26; the single headline figure 48 on wide screens and 44 on
 * phones (`heroCompact`, also the native app's hero). Weights are 400, 500 and 600 only. Financial numbers use tabular
 * figures everywhere.
 */
export const fontSize = { xs: 13, sm: 14, md: 16, lg: 18, xl: 24, title: 26, xxl: 34, heroCompact: 44, hero: 48 } as const;

/** Line heights paired with each size (px). */
export const lineHeight = { xs: 18, sm: 20, md: 24, lg: 24, xl: 30, title: 32, xxl: 40, heroCompact: 48, hero: 52 } as const;

/** Text styles built only from `fontSize` and `lineHeight` (native app; the web uses the same values as CSS variables). */
export const type = {
  hero: { size: fontSize.heroCompact, line: lineHeight.heroCompact, weight: 600, tracking: -0.9 },
  display: { size: fontSize.xxl, line: lineHeight.xxl, weight: 600, tracking: -0.6 },
  title1: { size: fontSize.title, line: lineHeight.title, weight: 600, tracking: -0.4 },
  title2: { size: fontSize.lg, line: lineHeight.lg, weight: 600, tracking: -0.2 },
  headline: { size: fontSize.md, line: lineHeight.md, weight: 600, tracking: -0.1 },
  body: { size: fontSize.md, line: lineHeight.md, weight: 400, tracking: 0 },
  callout: { size: fontSize.md, line: lineHeight.md, weight: 400, tracking: 0 },
  footnote: { size: fontSize.sm, line: lineHeight.sm, weight: 400, tracking: 0 },
  caption: { size: fontSize.xs, line: lineHeight.xs, weight: 500, tracking: 0.1 },
  overline: { size: fontSize.xs, line: lineHeight.xs, weight: 600, tracking: 0.4 },
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, x3: 32, x4: 40, x5: 48, x6: 64 } as const;

/**
 * Radius roles (Phase 10D): `control` 10 (buttons, inputs, segmented controls), `card` 16 (grouped panels, callouts),
 * `dialog` 20 (dialogs, sheets, floating bars, the statement panel), `badge` full rounding (count badges only).
 */
export const radius = { control: 10, card: 16, dialog: 20, badge: 999 } as const;

/**
 * Motion. Short and calm: most feedback is `fast`, things that appear use `base`,
 * larger surfaces `slow`, charts drawing in `chart`. Movement is small (4–8px), never bouncy.
 * Exits are quicker than entrances. Everything collapses to instant with reduced motion.
 */
export const motion = {
  instant: 80, // press feedback (applied on :active, so a tap answers at once)
  fast: 140, // hover, focus, small state changes, exits
  base: 220, // things appearing: menus, tooltips, values changing
  slow: 320, // dialogs, sheets, pages
  chart: 700, // charts drawing in, progress filling
  stagger: 45, // delay between sections appearing together
  easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', // standard: state changes
  easeOut: 'cubic-bezier(0.16, 1, 0.3, 1)', // entrances: quick start, soft landing
  easeIn: 'cubic-bezier(0.4, 0, 1, 1)', // exits
  spring: { damping: 22, stiffness: 260, mass: 1 },
} as const;

export const glass = {
  blur: 24,
  saturate: 1.8,
  /** expo-blur intensity for the same visual weight. */
  nativeIntensity: 60,
} as const;

export const layout = {
  mobileGutter: 16,
  desktopSidebar: 240,
  desktopContentMax: 1280,
  touchTarget: 44,
} as const;

/** Clean, saturated categorical hues for category dots and charts (never the only cue: always paired with a label). */
export const categorical = {
  light: ['#2F6BF0', '#D9307A', '#0D9488', '#7C4DEB', '#E0640F', '#18A04C', '#0B8FC4', '#E11D48'],
  dark: ['#79A6FF', '#F472B6', '#2DD4BF', '#A78BFA', '#FB923C', '#4ADE80', '#38BDF8', '#FB7185'],
} as const;

export const tokens = { light, dark, fontFamily, fontSize, lineHeight, type, space, radius, motion, glass, layout } as const;
export type Tokens = typeof tokens;
