import { describe, expect, it } from 'vitest';
import { categorical, categoryColorFor, contrastRatio, dark, fontSize, light, lineHeight, type } from '../src';
import { DEFAULT_CATEGORIES } from '@clarity/shared';

describe.each([['light', light], ['dark', dark]] as const)('%s scheme contrast (WCAG AA)', (_n, c) => {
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
  it('accent button text ≥ 4.5:1', () => {
    expect(contrastRatio(c.accentText, c.accent)).toBeGreaterThanOrEqual(4.5);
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

describe('categorical palette', () => {
  it('every hue is distinguishable from the card surface (3:1, used for dots and bars with labels)', () => {
    for (const h of categorical.light) expect(contrastRatio(h, light.surface)).toBeGreaterThanOrEqual(3);
    for (const h of categorical.dark) expect(contrastRatio(h, dark.surface)).toBeGreaterThanOrEqual(3);
  });
  it('Phase 10J: no shared colours: 24 distinct per scheme, enough for every default expense category', () => {
    const expense = DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense').length; // 22
    for (const p of [categorical.light, categorical.dark]) {
      expect(new Set(p.map((h) => h.toUpperCase())).size).toBe(p.length);
      expect(p.length).toBeGreaterThanOrEqual(expense);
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
