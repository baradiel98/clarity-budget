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
 * Phase 36: the material of liquidglass.onemorethink.dev (MIT), in CSS. A panel is a thick pane: whiter in the middle, the
 * sky showing through its edge, a deep soft shadow. A button is a pebble: shaded at the top, lit along the bottom.
 * No picture of the page is taken, so nothing on the screen is copied, and it is the same in every browser.
 */
/**
 * The thick middle of a pane, as a picture cut in nine: solid inside, fading over the last 15 px, so the sky behind shows
 * strongest along the edge, in whatever colour it has there. Text starts at 16 px, on the solid part.
 */
const pane = (rgb: string, a: number): string => {
  const stops = [[0, 1], [0.35, 0.8], [0.7, 0.28], [1, 0]].map(([o, k]) => `<stop offset='${o}' stop-color='rgb(${rgb})' stop-opacity='${(a * k!).toFixed(3)}'/>`).join('');
  // corners turn on 30 px: solid to 15, clear at 30
  const ring = `<stop offset='.5' stop-color='rgb(${rgb})' stop-opacity='${a}'/>` + [[0.675, 0.8], [0.85, 0.28], [1, 0]].map(([o, k]) => `<stop offset='${o}' stop-color='rgb(${rgb})' stop-opacity='${(a * k!).toFixed(3)}'/>`).join('');
  const line = (id: string, at: string) => `<linearGradient id='${id}' ${at}>${stops}</linearGradient>`;
  const corner = (id: string, x: number, y: number) => `<radialGradient id='${id}' gradientUnits='userSpaceOnUse' cx='${x}' cy='${y}' r='30'>${ring}</radialGradient>`;
  const box = (x: number, y: number, w: number, h: number, fill: string) => `<path d='M${x} ${y}h${w}v${h}h-${w}z' fill='${fill}'/>`;
  const solid = `rgb(${rgb})' fill-opacity='${a}`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='90' height='90' shape-rendering='crispEdges'><defs>`
    + line('t', "x1='0' y1='1' x2='0' y2='0'") + line('b', "x1='0' y1='0' x2='0' y2='1'") + line('l', "x1='1' y1='0' x2='0' y2='0'") + line('r', "x1='0' y1='0' x2='1' y2='0'")
    + corner('p', 30, 30) + corner('q', 60, 30) + corner('s', 60, 60) + corner('u', 30, 60) + '</defs>'
    + box(0, 0, 30, 30, 'url(#p)') + box(60, 0, 30, 30, 'url(#q)') + box(60, 60, 30, 30, 'url(#s)') + box(0, 60, 30, 30, 'url(#u)')
    + box(30, 0, 30, 15, 'url(#t)') + box(30, 75, 30, 15, 'url(#b)') + box(0, 30, 15, 30, 'url(#l)') + box(75, 30, 15, 30, 'url(#r)')
    + box(30, 15, 30, 60, solid) + box(15, 30, 15, 30, solid) + box(60, 30, 15, 30, solid) + '</svg>';
  return `--pane: url("data:image/svg+xml,${svg.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}");`;
};
const glassLight = (ink: string, cta: string) => [
  '--glass: linear-gradient(155deg, rgba(255, 255, 255, 0.52), rgba(255, 255, 255, 0.42));', pane('255,255,255', 0.6), '--glass-line: transparent;', '--glass-well: rgba(255, 255, 255, 0.5);',
  `--glass-rim: inset 0 0 0 1px rgba(255, 255, 255, 0.8), inset 0 2px 1px #FFFFFF, inset 0 -5px 8px -5px rgba(255, 255, 255, 0.9), 0 2px 5px ${rgba(ink, 0.05)}, 0 24px 44px -18px ${rgba(ink, 0.34)};`,
  `--pebble: linear-gradient(180deg, ${rgba(ink, 0.15)}, ${rgba(ink, 0.03)} 48%, rgba(255, 255, 255, 0.6)), rgba(255, 255, 255, 0.55);`,
  `--pebble-edge: inset 0 2px 3px ${rgba(ink, 0.2)}, inset 0 0 0 1px rgba(255, 255, 255, 0.6), inset 0 -2px 1px #FFFFFF, inset 0 -9px 10px -5px rgba(255, 255, 255, 0.95), 0 9px 16px -7px ${rgba(ink, 0.36)};`,
  `--cta-face: radial-gradient(130% 120% at 50% 38%, ${cta} 52%, ${mix(cta, '#FFFFFF', 0.24)}) ${cta};`,
  `--cta-edge: inset 0 1.5px 1px rgba(255, 255, 255, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.13), inset 0 7px 9px -5px rgba(255, 255, 255, 0.3), inset 0 -9px 12px -6px rgba(255, 255, 255, 0.42), 0 9px 16px -9px ${rgba(cta, 0.7)};`,
  `--groove: ${rgba(ink, 0.09)};`, `--groove-edge: inset 0 1.5px 3px ${rgba(ink, 0.2)}, inset 0 -1px 0 rgba(255, 255, 255, 0.75);`,
  '--thumb: #FFFFFF;', `--thumb-edge: inset 0 -5px 7px -4px ${rgba(ink, 0.14)}, 0 1px 2px ${rgba(ink, 0.16)}, 0 6px 12px -4px ${rgba(ink, 0.3)};`,
  `--vessel: inset 0 0 0 1px rgba(255, 255, 255, 0.6), inset 0 2px 1px rgba(255, 255, 255, 0.95), inset 7px 0 9px -6px rgba(255, 255, 255, 0.8), inset -7px 0 9px -6px rgba(255, 255, 255, 0.55), inset 0 -10px 14px -8px rgba(255, 255, 255, 0.6);`,
  `--bar-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.7), inset 0 2px 1px #FFFFFF, inset 0 -8px 11px -6px rgba(255, 255, 255, 0.95), inset 0 9px 12px -9px ${rgba(ink, 0.22)}, 0 18px 34px -12px ${rgba(ink, 0.4)};`,
  `--sheet-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.8), inset 0 2px 1px #FFFFFF, 0 30px 70px -20px ${rgba(ink, 0.5)};`,
  `--lens-edge: inset 0 2px 3px ${rgba(ink, 0.22)}, inset 0 -2px 1px rgba(255, 255, 255, 0.95), inset 0 -8px 9px -6px rgba(255, 255, 255, 0.85), 0 6px 12px -6px ${rgba(ink, 0.35)};`,
  '--day: 1;', '--night: 0;',
];
const glassDark = () => [
  '--glass: linear-gradient(155deg, rgba(255, 255, 255, 0.11), rgba(255, 255, 255, 0.05));', pane('13,14,30', 0.4), '--glass-line: transparent;', '--glass-well: rgba(255, 255, 255, 0.1);',
  `--glass-rim: inset 0 0 0 1px rgba(255, 255, 255, 0.24), inset 0 1.5px 1px rgba(255, 255, 255, 0.5), inset 0 -6px 9px -5px rgba(255, 255, 255, 0.24), 0 26px 46px -18px rgba(0, 0, 0, 0.75);`,
  '--pebble: linear-gradient(180deg, rgba(255, 255, 255, 0.05), rgba(255, 255, 255, 0.15)), rgba(16, 17, 32, 0.6);',
  '--pebble-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.24), inset 0 1.5px 1px rgba(255, 255, 255, 0.3), inset 0 -8px 10px -5px rgba(255, 255, 255, 0.24), 0 10px 18px -8px rgba(0, 0, 0, 0.75);',
  '--cta-face: radial-gradient(130% 120% at 50% 38%, #FFFFFF 52%, #DAD9EA) #FFFFFF;',
  '--cta-edge: inset 0 2px 1px #FFFFFF, inset 0 -9px 12px -6px rgba(20, 18, 42, 0.32), 0 9px 16px -9px rgba(0, 0, 0, 0.85);',
  '--groove: rgba(0, 0, 0, 0.34);', '--groove-edge: inset 0 1.5px 3px rgba(0, 0, 0, 0.55), inset 0 -1px 0 rgba(255, 255, 255, 0.14);',
  '--thumb: linear-gradient(180deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.3));', '--thumb-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.18), inset 0 1.5px 1px rgba(255, 255, 255, 0.35), 0 6px 12px -4px rgba(0, 0, 0, 0.6);',
  '--vessel: inset 0 0 0 1px rgba(255, 255, 255, 0.2), inset 0 2px 1px rgba(255, 255, 255, 0.45), inset 7px 0 9px -6px rgba(255, 255, 255, 0.35), inset -7px 0 9px -6px rgba(255, 255, 255, 0.22), inset 0 -10px 14px -8px rgba(255, 255, 255, 0.3);',
  '--sheet-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.16), inset 0 1.5px 1px rgba(255, 255, 255, 0.35), 0 30px 70px -20px rgba(0, 0, 0, 0.9);',
  '--lens-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.2), inset 0 1.5px 1px rgba(255, 255, 255, 0.4), inset 0 -8px 9px -6px rgba(255, 255, 255, 0.22), 0 6px 12px -5px rgba(0, 0, 0, 0.6);',
  '--day: 0;', '--night: 1;',
];

/** The full colour scheme of a look: the app's own scheme with the look's ink, accent and surfaces in it. */
export function lookScheme(look: Look, mode: 'light' | 'dim' | 'oled'): ColorScheme {
  const p = palettes[look];
  if (mode === 'light') {
    const w = (t: number) => mix(p.sky[0], '#FFFFFF', t);
    return {
      ...light, bg: p.sky[0], bgElevated: w(0.88), surface: w(0.88), surfaceMuted: w(0.55), surfacePressed: w(0.3),
      text: p.ink, textSecondary: p.muted, textTertiary: mix(p.muted, p.sky[0], 0.035), iconMuted: mix(p.muted, p.sky[0], 0.3), border: rgba(p.ink, 0.1), borderStrong: rgba(p.ink, 0.24),
      accent: p.accent, accentSoft: rgba(p.accent, 0.12), hero: p.cta, heroEnd: p.cta, positive: '#074B2F', warning: '#6A2C00', negative: '#860D08', negativeSoft: '#FFE9E6',
      focus: p.accent, chartLine: p.accent, chartFill: rgba(p.accent, 0.14), chartGrid: rgba(p.ink, 0.1),
    };
  }
  const base = mode === 'oled' ? '#000000' : p.skyDark[0];
  const w = (t: number) => mix(base, '#FFFFFF', t);
  return {
    ...(mode === 'oled' ? oled : dark), bg: base, bgElevated: w(0.07), surface: w(0.07), surfaceMuted: w(0.12), surfacePressed: w(0.18),
    text: '#F7F6FF', textSecondary: '#E8E7F5', textTertiary: '#DAD9E8', iconMuted: '#A9A8BC', border: 'rgba(255, 255, 255, 0.13)', borderStrong: 'rgba(255, 255, 255, 0.3)',
    accent: p.accentDark, accentText: '#14122A', accentSoft: rgba(p.accentDark, 0.18), hero: p.skyDark[2], heroEnd: p.skyDark[2], positive: '#A9F5CD', warning: '#FFDCB8', negative: '#FFD0CB', negativeSoft: '#4A1D22',
    focus: '#FFFFFF', chartLine: p.accentDark, chartFill: rgba(p.accentDark, 0.18),
  };
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
/** Marked important because boardui.css repeats the original colours that way. The looks as CSS: `data-look` on the root chooses one, in the same light / Dim / OLED blocks as the tokens. */
export function looksCss(): string {
  const block = (look: Look, mode: 'light' | 'dim' | 'oled') => {
    const p = palettes[look], from: ColorScheme = mode === 'light' ? light : mode === 'dim' ? dark : oled, to = lookScheme(look, mode);
    const sky = mode === 'light' ? p.sky : ([to.bg, ...p.skyDark.slice(1)] as string[]);
    return [
      ...(Object.keys(to) as (keyof ColorScheme)[]).filter((k) => mode !== 'light' || to[k] !== from[k]).map((k) => `--c-${kebab(k)}: ${to[k]} !important;`),
      ...sky.slice(1).map((c, i) => `--sky-${i + 1}: ${c};`),
      ...(mode === 'light' ? p.liquid : liquidDark).map((c, i) => `--liquid-${i}: ${c};`),
      ...(mode === 'light'
        ? glassLight(p.ink, p.cta)
        : glassDark()),
      `--sky-strength: ${mode === 'oled' ? 0.45 : 1};`,
      `--liquid-over: ${mode === 'light' ? '#FFB3AB' : '#8E1F2B'};`,
      ...(mode === 'light' ? [`--sun: ${p.sun};`, `--cta: ${p.cta};`, '--cta-text: #FFFFFF;'] : ['--cta: #FFFFFF;', '--cta-text: #14122A;']),
    ].join(' ');
  };
  // Settings' colour choices: each look's own sky, by day and by night, with its sun and moon
  const scene = (s: Five, orb: string, at: string) => `radial-gradient(circle at ${at}, ${orb} 11px, transparent 11.6px), radial-gradient(75% 90% at 0% 100%, ${s[1]}, transparent), radial-gradient(70% 90% at 100% 100%, ${s[2]}, transparent), radial-gradient(80% 90% at 90% 0%, ${s[3]}, transparent), radial-gradient(70% 80% at 45% 60%, ${s[4]}, transparent), ${s[0]}`;
  const swatches = LOOKS.map((l) => { const p = palettes[l]; return `[data-look-swatch='${l}'] { background: ${scene(p.sky, p.sun, '20% 34%')}; } [data-look-swatch='${l}']::before { background: ${scene(p.skyDark, '#F4F1FF', '82% 34%')}; }`; }).join('\n');
  return `${swatches}\n` + LOOKS.map((l) => {
    const at = `[data-look='${l}']`, [sys, set] = [`:root:not([data-theme='light'])${at}`, `:root[data-theme='dark']${at}`], o = `[data-dark-style='oled']`;
    return `:root[data-theme='light']${at}, :root${at} { ${block(l, 'light')} }
@media (prefers-color-scheme: dark) { ${sys} { ${block(l, 'dim')} } ${sys}${o} { ${block(l, 'oled')} } }
${set} { ${block(l, 'dim')} }
${set}${o} { ${block(l, 'oled')} }`;
  }).join('\n');
}
