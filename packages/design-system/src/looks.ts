import { dark, light, oled, type ColorScheme } from './tokens';

/**
 * Phase 27 (owner: "Daybreak as default, and add all six in Preferences"): the app's colour. Each look is a sky (a base
 * and four soft colours that drift behind the glass), its ink, a sun, the main button, and five liquids for the budget
 * tiles. Everything else is worked out from those, so all six follow the same contrast rules (tested in looks.test.ts).
 */
export const LOOKS = ['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl'] as const;
export type Look = (typeof LOOKS)[number];
export const DEFAULT_LOOK: Look = 'daybreak';

type Five = readonly [string, string, string, string, string];
export interface Palette {
  /** Base, then the four drifting colours. */
  sky: Five; skyDark: Five;
  ink: string; muted: string;
  /** Links, chosen tabs and chart lines. */
  accent: string; accentDark: string;
  sun: string;
  /** The main button (white text) in light; dark uses white with dark text. */
  cta: string;
  liquid: Five;
}

export const palettes: Record<Look, Palette> = {
  daybreak: { sky: ['#CFE3FF', '#FFB48A', '#FF9FB4', '#8FC4FF', '#FFE2A3'], skyDark: ['#0D1030', '#6A2C62', '#2B2F86', '#0D4A63', '#8A3D43'], ink: '#1C1930', muted: '#453F5F', accent: '#3F2A86', accentDark: '#FFD3B5', sun: '#FFB347', cta: '#1C1930', liquid: ['#FFB14A', '#FF7F9D', '#5FA8FF', '#FF8F63', '#A98BFF'] },
  lagoon: { sky: ['#D3F4F2', '#8FE3D3', '#7FD0F2', '#A8DCFF', '#D8F5B8'], skyDark: ['#03191F', '#0A5A58', '#0B3F66', '#0A4A4F', '#1F6148'], ink: '#062B33', muted: '#1F4A52', accent: '#075062', accentDark: '#B5F7E9', sun: '#FF8462', cta: '#073B45', liquid: ['#4FD0B5', '#58B8F0', '#FF9D7D', '#9BD66B', '#8AA4FF'] },
  blurple: { sky: ['#DFE0FF', '#A9B0FF', '#C3AEFC', '#9FD0FF', '#FFE39A'], skyDark: ['#0C0B2C', '#3D2F9E', '#2A2A8C', '#123F78', '#5A3B7E'], ink: '#17153F', muted: '#3C3A68', accent: '#332FAD', accentDark: '#D5D7FF', sun: '#FFC531', cta: '#3A36C9', liquid: ['#8D93FF', '#FFC94A', '#6CBCFF', '#FF9CC4', '#B58CFF'] },
  clearsky: { sky: ['#F2F8FF', '#6FB4FF', '#93CBFF', '#EEF6FF', '#D3E8FF'], skyDark: ['#050D1C', '#0F4FA8', '#0B3A80', '#071A35', '#123F6E'], ink: '#0A2140', muted: '#243D5B', accent: '#0A3C89', accentDark: '#C2DFFF', sun: '#FFB629', cta: '#0A56C8', liquid: ['#5AA9FF', '#FF8D8D', '#FFC04D', '#6FD3A8', '#A593FF'] },
  citrus: { sky: ['#FFF3C4', '#FFD55C', '#FFBD8A', '#D9EE8E', '#FFE99A'], skyDark: ['#150D24', '#6B3048', '#3D2A6A', '#24483A', '#6A3A34'], ink: '#2B1D06', muted: '#574315', accent: '#7A1F55', accentDark: '#FFE6A3', sun: '#FF6A3D', cta: '#2B1D06', liquid: ['#FFC22E', '#FF8F5C', '#A9D146', '#FF7D8C', '#5CC4D6'] },
  pearl: { sky: ['#F1F1F4', '#E3DCF2', '#F7DFE2', '#D9E7F3', '#F3EFDC'], skyDark: ['#0C0C10', '#33304A', '#432F3B', '#22394A', '#3F3A2E'], ink: '#17171C', muted: '#4A4A55', accent: '#3F3A78', accentDark: '#DAD6FA', sun: '#FF6B57', cta: '#17171C', liquid: ['#B9B3EA', '#F3A9B4', '#9CC6EA', '#ECC98C', '#A5D3BD'] },
};
/** The budget tiles' liquids wherever the app is dark: deep enough for light text, the same in every look. */
export const liquidDark: Five = ['#A8501C', '#B02F5C', '#2660C4', '#A8432C', '#6A45C4'];

/** `b` laid over `a` at `t` (0 to 1), as #RRGGBB. */
export const mix = (a: string, b: string, t: number): string =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const rgba = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${a})`;

/** How much white the glass adds over the sky: the least of it, which the contrast tests use. */
export const GLASS_TINT = { light: 0.42, dark: 0.05 } as const;
/**
 * Phase 61: by night (Dim) the panes are smoked: this much of the sky's own dark, so that near-white words keep 4.5:1 over
 * the sky's warmest colour wherever it drifts, also inside a lighter field or button. `WELL` is what those add.
 */
export const SMOKE = { most: 0.4, least: 0.3 } as const;
export const WELL = 0.1;
/** The stars pass behind words, so they are no brighter than words can bear (at `STAR_MOST`, the top of their twinkle). The bright ones are around the moon, where there are none (`.tl-pic::before`). */
export const STAR = { dim: '#585E80', oled: '#8086A4' } as const;
export const STAR_MOST = 0.75;
export const SKY_STRENGTH = { light: 1, dim: 1, oled: 0.45 } as const;

/** Looks whose sky runs deepest under words by day: their quietest text is the secondary shade, so it has room to spare as the sky moves (owner, 2026-12-27; it was 4.55 to 4.68:1). */
export const ROOMIER: readonly Look[] = ['clearsky', 'daybreak', 'blurple'];

/** The full colour scheme of a look: the app's own scheme with the look's ink, accent and surfaces in it. */
export function lookScheme(look: Look, mode: 'light' | 'dim' | 'oled'): ColorScheme {
  const p = palettes[look];
  if (mode === 'light') {
    const w = (t: number) => mix(p.sky[0], '#FFFFFF', t);
    return {
      ...light, bg: p.sky[0], bgElevated: w(0.88), surface: w(0.88), surfaceMuted: w(0.55), surfacePressed: w(0.3),
      text: p.ink, textSecondary: p.muted, textTertiary: ROOMIER.includes(look) ? p.muted : mix(p.muted, p.sky[0], 0.035), iconMuted: mix(p.muted, p.sky[0], 0.3), border: rgba(p.ink, 0.1), borderStrong: rgba(p.ink, 0.24),
      accent: p.accent, accentSoft: rgba(p.accent, 0.12), hero: p.cta, heroEnd: p.cta, positive: '#074B2F', warning: '#6A2C00', negative: '#860D08', negativeSoft: '#FFE9E6',
      focus: p.accent, chartLine: p.accent, chartFill: rgba(p.accent, 0.14), chartGrid: rgba(p.ink, 0.1),
    };
  }
  const base = mode === 'oled' ? '#000000' : p.skyDark[0];
  const w = (t: number) => mix(base, '#FFFFFF', t);
  return {
    ...(mode === 'oled' ? oled : dark), bg: base, bgElevated: w(0.07), surface: w(0.07), surfaceMuted: w(0.12), surfacePressed: w(0.18),
    text: '#F7F6FF', textSecondary: '#E8E7F5', textTertiary: '#E4E3F0', iconMuted: '#A9A8BC', border: 'rgba(255, 255, 255, 0.13)', borderStrong: 'rgba(255, 255, 255, 0.3)',
    accent: p.accentDark, accentText: '#14122A', accentSoft: rgba(p.accentDark, 0.18), hero: p.skyDark[2], heroEnd: p.skyDark[2], positive: '#A9F5CD', warning: '#FFDCB8', negative: '#FFD0CB', negativeSoft: '#4A1D22',
    focus: '#FFFFFF', chartLine: p.accentDark, chartFill: rgba(p.accentDark, 0.18),
  };
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
/** Marked important because boardui.css repeats the original colours that way. The looks as CSS: `data-look` on the root chooses one, in the same light / Dim / OLED blocks as the tokens. */
export function looksCss(): string {
  const block = (look: Look, mode: 'light' | 'dim' | 'oled') => {
    const p = palettes[look], from: ColorScheme = mode === 'light' ? light : mode === 'dim' ? dark : oled, to = lookScheme(look, mode);
    const sky = mode === 'light' ? p.sky : ([to.bg, ...p.skyDark.slice(1)] as string[]), base = p.skyDark[0];
    return [
      ...(Object.keys(to) as (keyof ColorScheme)[]).filter((k) => mode !== 'light' || to[k] !== from[k]).map((k) => `--c-${kebab(k)}: ${to[k]} !important;`),
      ...sky.slice(1).map((c, i) => `--sky-${i + 1}: ${c};`),
      ...(mode === 'light' ? p.liquid : liquidDark).map((c, i) => `--liquid-${i}: ${c};`),
      ...(mode === 'light'
        ? ['--glass: linear-gradient(155deg, rgba(255, 255, 255, 0.64), rgba(255, 255, 255, 0.42));', '--glass-line: rgba(255, 255, 255, 0.6);', '--glass-well: rgba(255, 255, 255, 0.5);', `--glass-rim: inset 0 1px 0 rgba(255, 255, 255, 0.95), inset 1px 0 0 rgba(255, 255, 255, 0.4), 0 14px 34px -18px ${rgba(p.ink, 0.3)};`, '--day: 1;', '--night: 0;']
        : [mode === 'oled' ? '--glass: linear-gradient(155deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.05));' : `--glass: linear-gradient(155deg, ${rgba(base, SMOKE.least)}, ${rgba(base, SMOKE.most)});`, '--glass-line: rgba(255, 255, 255, 0.14);', `--glass-well: rgba(255, 255, 255, ${WELL});`, `--star: ${STAR[mode]};`, '--glass-rim: inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 18px 40px -18px rgba(0, 0, 0, 0.6);', '--day: 0;', '--night: 1;']),
      `--sky-strength: ${SKY_STRENGTH[mode]};`,
      `--liquid-over: ${mode === 'light' ? '#FFB3AB' : '#8E1F2B'};`,
      ...(mode === 'light' ? [`--sun: ${p.sun};`, `--cta: ${p.cta};`, '--cta-text: #FFFFFF;'] : ['--cta: #FFFFFF;', '--cta-text: #14122A;']),
    ].join(' ');
  };
  const swatches = LOOKS.map((l) => { const s = palettes[l].sky; return `[data-look-swatch='${l}'] { background: conic-gradient(from 210deg, ${s[1]}, ${s[2]}, ${s[3]}, ${s[4]}, ${s[1]}); }`; }).join('\n');
  return `${swatches}\n` + LOOKS.map((l) => {
    const at = `[data-look='${l}']`, [sys, set] = [`:root:not([data-theme='light'])${at}`, `:root[data-theme='dark']${at}`], o = `[data-dark-style='oled']`;
    return `:root[data-theme='light']${at}, :root${at} { ${block(l, 'light')} }
@media (prefers-color-scheme: dark) { ${sys} { ${block(l, 'dim')} } ${sys}${o} { ${block(l, 'oled')} } }
${set} { ${block(l, 'dim')} }
${set}${o} { ${block(l, 'oled')} }`;
  }).join('\n');
}
