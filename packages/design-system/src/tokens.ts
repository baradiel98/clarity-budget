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
  bg: '#F3F5F9',
  bgElevated: '#F7F9FC',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF1F6',
  surfacePressed: '#E4E9F1',
  text: '#0F1B2D',
  textSecondary: '#3A4558',
  textTertiary: '#4F596A',
  border: 'rgba(15, 27, 45, 0.08)',
  borderStrong: 'rgba(15, 27, 45, 0.16)',
  accent: '#1A5BC8',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(29, 99, 216, 0.11)',
  brand: '#1F28C9',
  onBrand: '#FFFFFF',
  onBrandMuted: '#D5D8F7',
  onBrandNegative: '#FFB0A8',
  positive: '#127842',
  positiveSoft: 'rgba(14, 160, 90, 0.10)',
  warning: '#A94E0A',
  warningSoft: 'rgba(234, 120, 20, 0.12)',
  negative: '#C4314B',
  negativeSoft: 'rgba(225, 45, 35, 0.08)',
  focus: '#1D63D8',
  glassFill: 'rgba(255, 255, 255, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.8)',
  glassShadow: '0 14px 34px rgba(20, 40, 80, 0.16)',
  overlay: 'rgba(15, 23, 38, 0.32)',
  chartLine: '#1D63D8',
  chartFill: 'rgba(29, 99, 216, 0.14)',
  chartGrid: 'rgba(15, 27, 45, 0.08)',
  chartNeutral: '#A2A5B0',
  chartPositive: '#1FAF62',
  shadowSm: '0 1px 2px rgba(18, 38, 63, 0.04), 0 2px 10px rgba(40, 90, 180, 0.04)',
  shadowMd: '0 1px 3px rgba(18, 38, 63, 0.05), 0 10px 30px rgba(40, 90, 180, 0.08)',
};

export const dark: ColorScheme = {
  bg: '#0C1018',
  bgElevated: '#111621',
  surface: '#151B26',
  surfaceMuted: '#1C2431',
  surfacePressed: '#252E3D',
  text: '#EEF2F8',
  textSecondary: '#C7CFDB',
  textTertiary: '#A3AEBF',
  border: 'rgba(255, 255, 255, 0.07)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  accent: '#6EA4FF',
  accentText: '#071833',
  accentSoft: 'rgba(110, 164, 255, 0.16)',
  brand: '#2A33C7',
  onBrand: '#F3F3F6',
  onBrandMuted: '#D2D5F5',
  onBrandNegative: '#FFB0A8',
  positive: '#45CC8A',
  positiveSoft: 'rgba(79, 211, 148, 0.12)',
  warning: '#F0A24C',
  warningSoft: 'rgba(246, 179, 92, 0.13)',
  negative: '#FF7A8A',
  negativeSoft: 'rgba(255, 138, 128, 0.12)',
  focus: '#8DB8FF',
  glassFill: 'rgba(21, 27, 38, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.12)',
  glassShadow: '0 14px 34px rgba(0, 0, 0, 0.55)',
  overlay: 'rgba(0, 0, 0, 0.55)',
  chartLine: '#6EA4FF',
  chartFill: 'rgba(110, 164, 255, 0.18)',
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
  /** Phase 10H (owner's choice): Inter everywhere, text and numbers, on every device (supersedes Schibsted Grotesk). */
  webStack: "'Inter Variable', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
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
 * Phase 10I (runway direction): controls 12, cards 22, sheets 28; the tab bar is a 22 px glass capsule.
 * Phase 10H (native iOS): controls 12, grouped lists 22, sheets 28; buttons and the tab bar are capsules.
 * Phase 10G (Moonsight look): controls 12, cards 20, sheets 28; chips and the tab bar are pills.
 * Phase 10F ("Tiles and Glass"): inputs 14, tiles 24, sheets, dialogs and the statement 28; every button is a pill
 * (`badge`, full rounding). Supersedes the Phase 10D roles below.
 * Radius roles (Phase 10D): `control` 10 (buttons, inputs, segmented controls), `card` 16 (grouped panels, callouts),
 * `dialog` 20 (dialogs, sheets, floating bars, the statement panel), `badge` full rounding (count badges only).
 */
export const radius = { control: 12, card: 22, dialog: 28, badge: 999 } as const;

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

/**
 * Categorical hues for category circles and charts (never the only cue: always paired with a label).
 * Phase 10J (owner: "do not share colours"): 24 per scheme, one per expense category by position (enough for the 12
 * defaults and 12 more); past 24 `categoryColorFor` generates one. Phase 10J fix: no greens or teals, so no category
 * looks like money coming in (the positive green); every colour is at least ΔE 30 from it (46+ in practice). The rest
 * were chosen from standard hue families to differ as much as possible (closest pair ΔE ≈ 10; ≈ 11 among the 12
 * defaults, which get the vivid ones). Every colour is at least
 * 3:1 on the card (white glyphs on light, the dark ground on dark).
 */
export const categorical = {
  // the 12 defaults (by position) get vivid colours; Other gets slate; muted greys and browns are last
  light: ['#2F6BF0', '#D9307A', '#7C4DEB', '#E0640F', '#0B8FC4', '#E11D48', '#C026D3', '#B45309',
    '#4338CA', '#155E75', '#9D174D', '#475569', '#86198F', '#991B1B', '#5B21B6', '#1E40AF',
    '#0369A1', '#C2410C', '#9333EA', '#DC2626', '#0891B2', '#57534E', '#1E293B', '#854D0E'],
  dark: ['#79A6FF', '#F472B6', '#A78BFA', '#FB923C', '#38BDF8', '#FB7185', '#E879F9', '#FBBF24',
    '#818CF8', '#67E8F9', '#F9A8D4', '#94A3B8', '#F0ABFC', '#FCA5A5', '#C4B5FD', '#93C5FD',
    '#7DD3FC', '#FDBA74', '#C084FC', '#F87171', '#22D3EE', '#A8A29E', '#CBD5E1', '#FDE047'],
} as const;

/**
 * The colour for the category at position `index` (see `categoryColorIndex`): the palette's while it lasts, then a
 * generated hue (golden-angle steps over 190°–420°, i.e. skipping greens and teals; a fixed lightness that keeps 3:1 on
 * the card), so no two categories share one and none looks like income.
 */
export function categoryColorFor(index: number, scheme: 'light' | 'dark'): string {
  const p = categorical[scheme];
  if (index < p.length) return p[index]!;
  const hue = Math.round(((190 + (((index - p.length) * 137.508) % 230)) % 360) * 10) / 10;
  return scheme === 'light' ? `hsl(${hue} 70% 32%)` : `hsl(${hue} 85% 72%)`;
}

export const tokens = { light, dark, fontFamily, fontSize, lineHeight, type, space, radius, motion, glass, layout } as const;
export type Tokens = typeof tokens;
