/*!
 * Liquid Glass — refraction (framework-free port of the liquid-glass plugin's Angular directive).
 *
 * The refraction field is a port of the fragment shader in liquid-glass-js
 * (https://github.com/dashersw/liquid-glass-js) — Copyright (c) 2025 Armagan
 * Amcalar, MIT. Permission is hereby granted, free of charge, to any person
 * obtaining a copy of that software to deal in it without restriction,
 * provided this notice travels with it; it is provided "as is", without
 * warranty of any kind. Keep this header on any copy or port.
 *
 * The port targets an SVG displacement filter fed by a live backdrop instead
 * of the library's html2canvas page snapshot.
 */

/**
 * Phase 16c (owner: "go with your recommendation"): bends the page behind a glass surface at its rim, the way real
 * glass does. A displacement map is baked per element size into a canvas, fed to an SVG filter, and used as
 * `backdrop-filter: url(#…) var(--lg-extra)` (the extra blur and saturation come from boardui.css per theme).
 *
 * Progressive enhancement only:
 * - SVG-referenced backdrop filters render in Chromium alone; Safari (every iPhone browser) parses them and paints
 *   nothing, and @supports cannot tell. So this gates on engine and does nothing elsewhere: the stylesheet's plain
 *   blur stays in effect there.
 * - More contrast or reduced transparency: nothing is attached, so the stylesheet's solid fallback applies.
 * The inline property is set with !important because boardui.css sets backdrop-filter with !important.
 * CSP: CSSOM writes and a data: PNG in feImage are both allowed (style-src 'self'; img-src data:).
 */
export interface LiquidGlassConfig {
  edgeIntensity: number;
  rimIntensity: number;
  baseIntensity: number;
  edgeDistance: number;
  rimDistance: number;
  baseDistance: number;
  cornerBoost: number;
  rippleEffect: number;
  blurRadius: number;
  /** Centre distortion; off keeps the middle (and the labels on it) legible. */
  warp: boolean;
  /**
   * Phase 19f: chromatic dispersion. Red is bent this fraction more and blue this fraction less than green, so a faint
   * colour fringe appears only where the glass bends the page (the rim). 0 = none (the preset).
   */
  dispersion?: number;
}

/** The plugin's tuned preset (fit against the reference render; do not retune casually). */
const GLASS_PRESET: LiquidGlassConfig = {
  edgeIntensity: 0.015, rimIntensity: 0.028, baseIntensity: 0.05,
  edgeDistance: 0.5, rimDistance: 1.7, baseDistance: 0.2,
  cornerBoost: 0.06, rippleEffect: 0.26, blurRadius: 2, warp: false,
};
/**
 * Phase 19f: the Clear bar style (owner's iOS 26 references, then the liquidglassdesign.com guide: "refracted and
 * magnified near the edges", "clear, thin, low-tint", "a subtle chromatic fringe only at the edges", no frosted blur):
 * a slightly stronger edge bend, no ripple (it doubled the page), no SVG blur (the stylesheet's blur does it). The
 * colour split (`dispersion`) was tried and removed: the owner's screen recording shows no fringe on the resting bar. The centre stays
 * unwarped so the names stay legible.
 */
export const CLEAR_GLASS: Partial<LiquidGlassConfig> = { edgeIntensity: 0.025, rimIntensity: 0.04, edgeDistance: 0.3, rippleEffect: 0, blurRadius: 0 };
const SUPERSAMPLE = 2; // the rim lives in 1–2 px; a 1× map smears it
const MAX_MAP_EDGE = 1400;
const BLUR_STD_PER_RADIUS = 0.35;
const SOLID_QUERY = '(prefers-reduced-transparency: reduce), (prefers-contrast: more)';

interface FilterEntry { id: string; node: SVGFilterElement; refs: number }
const filters = new Map<string, FilterEntry>();
let defs: SVGSVGElement | null = null;
let nextId = 0;

/** Chromium only (see above). Exported for tests of the fallback. */
export function refractionSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  if (brands) return brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/i.test(b.brand));
  return /Chrome\//.test(navigator.userAgent);
}

/** Attach refraction to an element; returns the cleanup. Inert where unsupported. */
export function attachLiquidGlass(host: HTMLElement, config: Partial<LiquidGlassConfig> = {}): () => void {
  if (!refractionSupported() || typeof ResizeObserver !== 'function') return () => {};
  const solid = window.matchMedia?.(SOLID_QUERY);
  let currentKey: string | null = null;
  let frame = 0;
  let debounce: ReturnType<typeof setTimeout> | undefined;

  const release = () => {
    if (!currentKey) return;
    const entry = filters.get(currentKey);
    currentKey = null;
    host.style.removeProperty('backdrop-filter');
    if (entry && --entry.refs <= 0) { filters.delete(entry.node.dataset['key']!); entry.node.remove(); }
  };
  const rebuild = () => {
    if (solid?.matches) { release(); return; }
    const w = Math.round(host.offsetWidth);
    const h = Math.round(host.offsetHeight);
    if (w < 2 || h < 2) return;
    const radius = Math.min(resolveRadius(getComputedStyle(host).borderTopLeftRadius, w, h), Math.min(w, h) / 2);
    const pageW = window.innerWidth;
    const pageH = window.innerHeight;
    const cfg: LiquidGlassConfig = { ...GLASS_PRESET, ...config };
    const key = [w, h, radius, pageW, pageH, JSON.stringify(cfg)].join('|');
    if (key === currentKey && filters.get(key)?.node.isConnected) return;
    release();
    const entry = acquireFilter(key, w, h, radius, pageW, pageH, cfg);
    currentKey = key;
    host.style.setProperty('backdrop-filter', `url(#${entry.id}) var(--lg-extra, saturate(150%))`, 'important');
  };
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(rebuild); };
  const onWindowResize = () => { clearTimeout(debounce); debounce = setTimeout(schedule, 180); };

  const ro = new ResizeObserver(schedule);
  ro.observe(host);
  window.addEventListener('resize', onWindowResize, { passive: true });
  solid?.addEventListener?.('change', schedule);
  schedule();
  return () => {
    ro.disconnect();
    window.removeEventListener('resize', onWindowResize);
    solid?.removeEventListener?.('change', schedule);
    clearTimeout(debounce);
    cancelAnimationFrame(frame);
    release();
  };
}

function acquireFilter(key: string, w: number, h: number, radius: number, pageW: number, pageH: number, cfg: LiquidGlassConfig): FilterEntry {
  let entry = filters.get(key);
  if (entry && entry.node.isConnected) { entry.refs++; return entry; }
  if (entry) filters.delete(key);
  const { mapUrl, scale } = buildDisplacementMap(w, h, radius, pageW, pageH, cfg);
  const id = `liquid-glass-${nextId++}`;
  const ns = 'http://www.w3.org/2000/svg';
  const filter = document.createElementNS(ns, 'filter');
  filter.setAttribute('id', id);
  // edge pixels sample up to scale/2 away plus the blur spread: size the region from the field, not a fixed 30 %
  const margin = (scale * (1 + (cfg.dispersion ?? 0))) / 2 + 3 * cfg.blurRadius * BLUR_STD_PER_RADIUS;
  const mx = (margin / w) * 100;
  const my = (margin / h) * 100;
  filter.setAttribute('x', `${-mx}%`);
  filter.setAttribute('y', `${-my}%`);
  filter.setAttribute('width', `${100 + 2 * mx}%`);
  filter.setAttribute('height', `${100 + 2 * my}%`);
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.dataset['key'] = key;
  const img = document.createElementNS(ns, 'feImage');
  img.setAttribute('href', mapUrl);
  img.setAttribute('x', '0');
  img.setAttribute('y', '0');
  img.setAttribute('width', String(w));
  img.setAttribute('height', String(h));
  img.setAttribute('preserveAspectRatio', 'none');
  img.setAttribute('result', 'map');
  const disp = document.createElementNS(ns, 'feDisplacementMap');
  disp.setAttribute('in', 'SourceGraphic');
  disp.setAttribute('in2', 'map');
  disp.setAttribute('scale', String(scale));
  disp.setAttribute('xChannelSelector', 'R');
  disp.setAttribute('yChannelSelector', 'G');
  disp.setAttribute('result', 'displaced');
  filter.append(img, disp);
  const d = cfg.dispersion ?? 0;
  if (d > 0) {
    // the same field at three strengths, one colour channel kept from each, added back together
    const channel = (k: number, rgb: 0 | 1 | 2, name: string) => {
      const dm = document.createElementNS(ns, 'feDisplacementMap');
      dm.setAttribute('in', 'SourceGraphic');
      dm.setAttribute('in2', 'map');
      dm.setAttribute('scale', String(scale * k));
      dm.setAttribute('xChannelSelector', 'R');
      dm.setAttribute('yChannelSelector', 'G');
      dm.setAttribute('result', `${name}-d`);
      const cm = document.createElementNS(ns, 'feColorMatrix');
      cm.setAttribute('in', `${name}-d`);
      cm.setAttribute('type', 'matrix');
      const rows = [0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => (r === rgb && c === r ? '1' : '0')).join(' '));
      cm.setAttribute('values', `${rows.join('  ')}  0 0 0 1 0`);
      cm.setAttribute('result', name);
      filter.append(dm, cm);
    };
    channel(1 + d, 0, 'lg-r');
    channel(1, 1, 'lg-g');
    channel(1 - d, 2, 'lg-b');
    const add = (a: string, b: string, out: string) => {
      const c = document.createElementNS(ns, 'feComposite');
      c.setAttribute('in', a); c.setAttribute('in2', b); c.setAttribute('operator', 'arithmetic');
      c.setAttribute('k1', '0'); c.setAttribute('k2', '1'); c.setAttribute('k3', '1'); c.setAttribute('k4', '0');
      c.setAttribute('result', out);
      filter.append(c);
    };
    add('lg-r', 'lg-g', 'lg-rg');
    add('lg-rg', 'lg-b', 'displaced');
  }
  if (cfg.blurRadius > 0) {
    const blur = document.createElementNS(ns, 'feGaussianBlur');
    blur.setAttribute('in', 'displaced');
    blur.setAttribute('stdDeviation', String(cfg.blurRadius * BLUR_STD_PER_RADIUS));
    filter.append(blur);
  }
  ensureDefs().querySelector('defs')!.appendChild(filter);
  entry = { id, node: filter, refs: 1 };
  filters.set(key, entry);
  return entry;
}

function ensureDefs(): SVGSVGElement {
  if (!defs || !defs.isConnected) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'liquid-glass-defs');
    svg.appendChild(document.createElementNS(ns, 'defs'));
    document.body.appendChild(svg);
    defs = svg;
  }
  return defs;
}

/** Bake the shader's refraction field (formulas transcribed 1:1 by the plugin from liquid-glass-js container.js). */
function buildDisplacementMap(w: number, h: number, radius: number, pageW: number, pageH: number, cfg: LiquidGlassConfig): { mapUrl: string; scale: number } {
  const ss = Math.max(0.25, Math.min(SUPERSAMPLE, MAX_MAP_EDGE / Math.max(w, h)));
  const bw = Math.max(1, Math.round(w * ss));
  const bh = Math.max(1, Math.round(h * ss));
  const r = radius * ss;
  const minDim = Math.min(w, h);
  const dx = new Float32Array(bw * bh);
  const dy = new Float32Array(bw * bh);
  let maxAbs = 0;
  for (let py = 0; py < bh; py++) {
    for (let px = 0; px < bw; px++) {
      const cx = (px + 0.5) / bw;
      const cy = (py + 0.5) / bh;
      const tx = Math.abs(px + 0.5 - bw / 2) - (bw / 2 - r);
      const ty = Math.abs(py + 0.5 - bh / 2) - (bh / 2 - r);
      const outside = Math.hypot(Math.max(tx, 0), Math.max(ty, 0));
      const inside = Math.min(Math.max(tx, ty), 0);
      const distPx = Math.max(-(outside + inside - r), 0) / ss;
      const edgeFall = Math.exp(-distPx * cfg.edgeDistance);
      const rimFall = Math.exp(-distPx * cfg.rimDistance);
      const baseFall = 1 - Math.exp(-distPx * cfg.baseDistance);
      const total = (cfg.warp ? baseFall * cfg.baseIntensity : 0) + edgeFall * cfg.edgeIntensity + rimFall * cfg.rimIntensity;
      let nx = cx - 0.5;
      let ny = cy - 0.5;
      const len = Math.hypot(nx, ny);
      if (len > 0) { nx /= len; ny /= len; }
      const corner = Math.exp(-(Math.max(Math.min(cx, 1 - cx), Math.min(cy, 1 - cy)) * minDim) * 0.3) * cfg.cornerBoost;
      const ripple = Math.sin((distPx / minDim) * 25) * cfg.rippleEffect * rimFall;
      const fx = (nx * (total + corner) - ny * ripple) * pageW;
      const fy = (ny * (total + corner) + nx * ripple) * pageH;
      const i = py * bw + px;
      dx[i] = fx;
      dy[i] = fy;
      maxAbs = Math.max(maxAbs, Math.abs(fx), Math.abs(fy));
    }
  }
  const scale = Math.max(maxAbs * 2, 1e-4);
  const bias = scale * (128 / 255 - 0.5); // 128 is not neutral for feDisplacementMap: pre-subtract the decode bias
  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(bw, bh);
  const data = image.data;
  for (let i = 0; i < bw * bh; i++) {
    data[i * 4] = clampByte(255 * (0.5 + (dx[i]! - bias) / scale));
    data[i * 4 + 1] = clampByte(255 * (0.5 + (dy[i]! - bias) / scale));
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return { mapUrl: canvas.toDataURL('image/png'), scale };
}

function resolveRadius(computed: string, w: number, h: number): number {
  const value = parseFloat(computed) || 0;
  return computed.trim().endsWith('%') ? (value / 100) * Math.min(w, h) : value;
}
function clampByte(v: number): number { return Math.max(0, Math.min(255, Math.round(v))); }
