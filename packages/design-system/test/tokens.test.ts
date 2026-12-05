import { describe, expect, it } from 'vitest';
import { categorical, categoryColorFor, contrastRatio, dark, darkScheme, fontSize, light, lineHeight, oled, tokensCss, type } from '../src';
import { DEFAULT_CATEGORIES } from '@clarity/shared';

describe.each([['light', light], ['dark (Dim)', dark], ['OLED', oled]] as const)('%s scheme contrast (WCAG AA)', (_n, c) => {
  const surfaces = [c.bg, c.surface, c.surfaceMuted];
  it.each(['text', 'textSecondary', 'textTertiary', 'accent', 'positive', 'warning', 'negative'] as const)('%s ≥ 4.5:1 on every surface', (key) => {
    for (const s of surfaces) expect(contrastRatio(c[key], s)).toBeGreaterThanOrEqual(4.5);
  });
  it('Phase 10A: secondary greys stay clearly readable on every background, including pressed rows (≥ 5.5:1)', () => {
    for (const s of [c.bg, c.bgElevated, c.surface, c.surfaceMuted, c.surfacePressed]) {
      expect(contrastRatio(c.textSecondary, s)).toBeGreaterThanOrEqual(5.5);
      expect(contrastRatio(c.textTertiary, s)).toBeGreaterThanOrEqual(5.5);
    }
    // the three text greys stay distinct steps (primary > secondary > tertiary on the card surface)
    expect(contrastRatio(c.text, c.surface)).toBeGreaterThan(contrastRatio(c.textSecondary, c.surface));
    expect(contrastRatio(c.textSecondary, c.surface)).toBeGreaterThan(contrastRatio(c.textTertiary, c.surface));
  });
  it('Phase 10C: text on the brand surface (sidebar, screen headers) ≥ 4.5:1; the "over" fill ≥ 3:1', () => {
    expect(contrastRatio(c.onBrand, c.brand)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(c.onBrandMuted, c.brand)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.onBrandNegative, c.brand)).toBeGreaterThanOrEqual(3);
  });
  it('Phase 17: white text on the Safe to Spend hero ≥ 4.5:1 at both ends of the gradient', () => {
    for (const h of [c.hero, c.heroEnd]) expect(contrastRatio('#FFFFFF', h)).toBeGreaterThanOrEqual(4.5);
  });
  it('accent button text ≥ 4.5:1', () => {
    expect(contrastRatio(c.accentText, c.accent)).toBeGreaterThanOrEqual(4.5);
  });
  it('Phase 11A: the icon grey (icons, chevrons, borders only) ≥ 3:1 on the ground and the groups, and fainter than any text grey', () => {
    for (const s of [c.bg, c.surface]) expect(contrastRatio(c.iconMuted, s)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(c.iconMuted, c.surface)).toBeLessThan(contrastRatio(c.textTertiary, c.surface));
  });
  it('Phase 11A: red text on its warning tint ≥ 4.5:1 (Needs attention rows)', () => {
    expect(contrastRatio(c.negative, c.negativeSoft.startsWith('#') ? c.negativeSoft : c.surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Phase 11A: Light, Dim and OLED', () => {
  it('the owner-approved grounds and groups (Phase 17 "Statement"): Light cool neutral / white, Dim blue-black, OLED true black', () => {
    expect([light.bg, light.surface, light.text]).toEqual(['#F3F5F9', '#FFFFFF', '#0B1220']);
    expect([dark.bg, dark.surface, dark.text]).toEqual(['#0C0F15', '#141922', '#F5F7FA']);
    expect([oled.bg, oled.surface, oled.text]).toEqual(['#000000', '#0B0E14', '#F5F7FA']);
  });
  it('Dim is never pure black or pure white; OLED is darker than Dim everywhere and brighter in text', () => {
    for (const k of ['bg', 'surface', 'text'] as const) expect([dark[k].toUpperCase()]).not.toContain('#000000');
    expect(dark.text.toUpperCase()).not.toBe('#FFFFFF');
    for (const k of ['bg', 'bgElevated', 'surface', 'surfaceMuted', 'surfacePressed'] as const) expect(contrastRatio(oled[k], '#000000')).toBeLessThan(contrastRatio(dark[k], '#000000'));
    expect(contrastRatio(oled.text, oled.surface)).toBeGreaterThan(contrastRatio(dark.text, dark.surface));
  });
  it('darkScheme: Dim unless OLED is chosen (missing = Dim, so older workspaces need no migration)', () => {
    expect(darkScheme(undefined)).toBe(dark);
    expect(darkScheme('dim')).toBe(dark);
    expect(darkScheme('oled')).toBe(oled);
  });
  it('the web CSS swaps in OLED only where the app is dark and the root says data-dark-style="oled"; OLED uses the dark category colours', () => {
    const css = tokensCss();
    expect(css).toContain(":root:not([data-theme='light'])[data-dark-style='oled']");
    expect(css).toContain(":root[data-theme='dark'][data-dark-style='oled']");
    const oledBlock = css.slice(css.indexOf(":root[data-theme='dark'][data-dark-style='oled']"));
    expect(oledBlock).toContain('--c-bg: #000000;');
    expect(oledBlock).toContain(`--cat-1: ${categorical.dark[0]};`);
  });
});

describe('Phase 10A type scale', () => {
  it('nothing below 13 px; body 16; secondary 14; section titles 18; key figures 24; page titles 26; hero 48 / 44', () => {
    expect(Math.min(...Object.values(fontSize))).toBe(13);
    expect(fontSize).toMatchObject({ xs: 13, sm: 14, md: 16, lg: 18, xl: 24, title: 26, heroCompact: 44, hero: 48 });
    expect(lineHeight).toMatchObject({ xs: 18, sm: 20, md: 24, lg: 24, title: 32, heroCompact: 48, hero: 52 });
    for (const k of Object.keys(fontSize) as (keyof typeof fontSize)[]) expect(lineHeight[k]).toBeGreaterThanOrEqual(fontSize[k]);
  });
  it('native text styles use the same scale (hero 44/48 on phones)', () => {
    expect(type.hero).toMatchObject({ size: 44, line: 48 });
    expect(type.body).toMatchObject({ size: 16, line: 24 });
    expect(type.footnote).toMatchObject({ size: 14, line: 20 });
    expect(type.caption.size).toBe(13);
    expect(new Set(Object.values(type).map((t) => t.weight))).toEqual(new Set([400, 500, 600].filter((w) => Object.values(type).some((t) => t.weight === w))));
    for (const t of Object.values(type)) expect([400, 500, 600]).toContain(t.weight);
  });
});

/** '#RRGGBB' as is; 'hsl(h s% l%)' converted. */
const toHex = (c: string) => {
  if (c.startsWith('#')) return c;
  const [h, sat, l] = c.match(/[\d.]+/g)!.map(Number) as [number, number, number];
  const a = (sat / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => { const k = (n + h / 30) % 12; const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(v * 255).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
};

describe('categorical palette', () => {
  it('every hue is distinguishable from the card surface (3:1, used for dots and bars with labels)', () => {
    for (const h of categorical.light) expect(contrastRatio(h, light.surface)).toBeGreaterThanOrEqual(3);
    for (const h of categorical.dark) expect(contrastRatio(h, dark.surface)).toBeGreaterThanOrEqual(3);
    for (const h of categorical.dark) expect(contrastRatio(h, oled.surface)).toBeGreaterThanOrEqual(3);
  });
  it('Phase 10J: no shared colours: 24 distinct per scheme, enough for every default expense category', () => {
    const expense = DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense').length; // 22
    for (const p of [categorical.light, categorical.dark]) {
      expect(new Set(p.map((h) => h.toUpperCase())).size).toBe(p.length);
      expect(p.length).toBeGreaterThanOrEqual(expense);
    }
  });

  it('Phase 10J: no category colour looks like income (at least ΔE 30 from the positive green), palette or generated', () => {
    const lab = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
      const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
      const [x, y, z] = [(r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, r * 0.2126 + g * 0.7152 + b * 0.0722, (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883];
      return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))] as const;
    };
    const dE = (a: string, b: string) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    for (const scheme of ['light', 'dark'] as const) {
      const pos = scheme === 'light' ? light.positive : dark.positive;
      for (let i = 0; i < 80; i++) expect(dE(toHex(categoryColorFor(i, scheme)), pos), `${scheme} #${i}`).toBeGreaterThanOrEqual(30);
    }
  });

  it('Phase 10J: past the palette, generated colours stay unique and at least 3:1 on the card', () => {
    const hslToHex = (s: string) => {
      const [h, sat, l] = s.match(/[\d.]+/g)!.map(Number) as [number, number, number];
      const a = (sat / 100) * Math.min(l / 100, 1 - l / 100);
      const f = (n: number) => { const k = (n + h / 30) % 12; const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
      return `#${f(0)}${f(8)}${f(4)}`;
    };
    for (const scheme of ['light', 'dark'] as const) {
      const all = Array.from({ length: 80 }, (_, i) => categoryColorFor(i, scheme));
      expect(all.slice(0, 24)).toEqual([...categorical[scheme]]);
      expect(new Set(all).size).toBe(80);
      const bg = scheme === 'light' ? light.surface : dark.surface;
      for (const c of all.slice(24)) expect(contrastRatio(hslToHex(c), bg), `${scheme} ${c}`).toBeGreaterThanOrEqual(3);
    }
  });
});
