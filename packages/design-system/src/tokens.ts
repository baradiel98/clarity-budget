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
  bg: '#EEEEF1',
  bgElevated: '#F6F6F8',
  surface: '#FFFFFF',
  surfaceMuted: '#F3F3F6',
  surfacePressed: '#E7E7EC',
  text: '#111216',
  textSecondary: '#3F424B',
  textTertiary: '#565A64',
  border: 'rgba(17, 18, 22, 0.07)',
  borderStrong: 'rgba(17, 18, 22, 0.14)',
  accent: '#2633D9',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(38, 51, 217, 0.08)',
  brand: '#1F28C9',
  onBrand: '#FFFFFF',
  onBrandMuted: '#D5D8F7',
  onBrandNegative: '#FFB0A8',
  positive: '#0E7A45',
  positiveSoft: 'rgba(14, 160, 90, 0.10)',
  warning: '#B04A07',
  warningSoft: 'rgba(234, 120, 20, 0.12)',
  negative: '#CC2A22',
  negativeSoft: 'rgba(225, 45, 35, 0.08)',
  focus: '#3B4BF0',
  glassFill: 'rgba(255, 255, 255, 0.62)',
  glassBorder: 'rgba(255, 255, 255, 0.75)',
  glassShadow: '0 10px 36px rgba(17, 18, 40, 0.12), 0 1px 2px rgba(17, 18, 40, 0.06)',
  overlay: 'rgba(14, 15, 22, 0.28)',
  chartLine: '#2633D9',
  chartFill: 'rgba(38, 51, 217, 0.12)',
  chartGrid: 'rgba(17, 18, 22, 0.07)',
  chartNeutral: '#A2A5B0',
  chartPositive: '#1FAF62',
  shadowSm: '0 1px 2px rgba(18, 38, 63, 0.04), 0 2px 10px rgba(40, 90, 180, 0.04)',
  shadowMd: '0 1px 3px rgba(18, 38, 63, 0.05), 0 10px 30px rgba(40, 90, 180, 0.08)',
};

export const dark: ColorScheme = {
  bg: '#0B0B0E',
  bgElevated: '#121216',
  surface: '#1A1A1F',
  surfaceMuted: '#232329',
  surfacePressed: '#2C2C33',
  text: '#F3F3F6',
  textSecondary: '#BDBFC7',
  textTertiary: '#A8ABB5',
  border: 'rgba(255, 255, 255, 0.07)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  accent: '#9AA3FF',
  accentText: '#0B0C24',
  accentSoft: 'rgba(154, 163, 255, 0.14)',
  brand: '#2A33C7',
  onBrand: '#F3F3F6',
  onBrandMuted: '#D2D5F5',
  onBrandNegative: '#FFB0A8',
  positive: '#4FD394',
  positiveSoft: 'rgba(79, 211, 148, 0.12)',
  warning: '#F6B35C',
  warningSoft: 'rgba(246, 179, 92, 0.13)',
  negative: '#FF8A80',
  negativeSoft: 'rgba(255, 138, 128, 0.12)',
  focus: '#A9B1FF',
  glassFill: 'rgba(40, 40, 48, 0.58)',
  glassBorder: 'rgba(255, 255, 255, 0.12)',
  glassShadow: '0 12px 40px rgba(0, 0, 0, 0.5), 0 1px 0 rgba(255, 255, 255, 0.06) inset',
  overlay: 'rgba(0, 0, 0, 0.55)',
  chartLine: '#9AA3FF',
  chartFill: 'rgba(154, 163, 255, 0.16)',
  chartGrid: 'rgba(255, 255, 255, 0.07)',
  chartNeutral: '#6E717C',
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
 * Phase 10F ("Tiles and Glass"): inputs 14, tiles 24, sheets, dialogs and the statement 28; every button is a pill
 * (`badge`, full rounding). Supersedes the Phase 10D roles below.
 * Radius roles (Phase 10D): `control` 10 (buttons, inputs, segmented controls), `card` 16 (grouped panels, callouts),
 * `dialog` 20 (dialogs, sheets, floating bars, the statement panel), `badge` full rounding (count badges only).
 */
export const radius = { control: 14, card: 24, dialog: 28, badge: 999 } as const;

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
