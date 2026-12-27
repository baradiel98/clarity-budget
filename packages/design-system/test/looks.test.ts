import { describe, expect, it } from 'vitest';
import { contrastRatio, DEFAULT_LOOK, GLASS_TINT, liquidDark, LOOKS, lookScheme, mix, palettes, SKY_STRENGTH, SMOKE, STAR, STAR_MOST, tokensCss, WELL } from '../src';

const over = (bg: string, t: number) => mix(bg, '#FFFFFF', t);

describe('Phase 27: the six colours', () => {
  it('Daybreak first and the default; six in all', () => {
    expect(DEFAULT_LOOK).toBe('daybreak');
    expect(LOOKS).toEqual(['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl']);
  });

  it.each(['clearsky', 'daybreak', 'blurple'] as const)('%s by day: even the quietest text has room to spare over every colour of its sky (≥ 5:1; owner, 2026-12-27)', (look) => {
    const c = lookScheme(look, 'light');
    expect(c.textTertiary).toBe(c.textSecondary);
    for (const s of palettes[look].sky) expect(contrastRatio(c.textTertiary, s), s).toBeGreaterThanOrEqual(5);
  });

  it('Clear sky by day: the link colour has the same room over every colour of its sky (≥ 5:1; owner, 2026-12-27: fix the colour, not one link at a time)', () => {
    for (const s of palettes.clearsky.sky) expect(contrastRatio(lookScheme('clearsky', 'light').accent, s), s).toBeGreaterThanOrEqual(5);
  });

  describe.each(LOOKS)('%s', (look) => {
    const p = palettes[look];
    it('light: every text colour on the bare sky (glass only lightens it), over every sky colour (≥ 4.5:1)', () => {
      const c = lookScheme(look, 'light');
      for (const s of p.sky) {
        for (const t of [c.text, c.textSecondary, c.textTertiary, c.accent, c.positive, c.warning, c.negative]) for (const on of [s, over(s, GLASS_TINT.light)]) expect(contrastRatio(t, on), `${t} on ${on}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    // Phase 61: words are on the bare sky, on a pane, or in a field or button on that pane, and a star can be behind any of them
    it.each(['dim', 'oled'] as const)('%s: the same, also with a star behind the words, on the sky, a pane and a field in it', (mode) => {
      const c = lookScheme(look, mode);
      for (const s of [c.bg, ...p.skyDark.slice(1)]) for (const starred of [s, mix(s, STAR[mode], STAR_MOST)]) {
        const sky = mix(c.bg, starred, SKY_STRENGTH[mode]);
        for (const pane of mode === 'oled' ? [over(sky, GLASS_TINT.dark), over(sky, 0.1)] : [mix(sky, p.skyDark[0], SMOKE.least), mix(sky, p.skyDark[0], SMOKE.most)]) {
          for (const on of [sky, pane, over(pane, WELL)]) for (const t of [c.text, c.textSecondary, c.textTertiary, c.accent, c.positive, c.warning, c.negative]) {
            expect(contrastRatio(t, on), `${t} on ${on} (${s})`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    });
    it('the opaque surfaces (dialogs, menus, fields) keep the app’s rules: greys ≥ 5.5:1, colours ≥ 4.5:1', () => {
      for (const mode of ['light', 'dim', 'oled'] as const) {
        const c = lookScheme(look, mode);
        for (const s of [c.bg, c.bgElevated, c.surface, c.surfaceMuted, c.surfacePressed]) for (const t of [c.textSecondary, c.textTertiary]) expect(contrastRatio(t, s), `${mode} ${t} on ${s}`).toBeGreaterThanOrEqual(5.5);
        for (const s of [c.bg, c.surface, c.surfaceMuted]) for (const t of [c.text, c.accent, c.positive, c.warning, c.negative]) expect(contrastRatio(t, s), `${mode} ${t} on ${s}`).toBeGreaterThanOrEqual(4.5);
        for (const s of [c.bg, c.surface]) expect(contrastRatio(c.iconMuted, s)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(c.accentText, c.accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio('#FFFFFF', c.hero)).toBeGreaterThanOrEqual(4.5);
      }
    });
    it('the main button and the budget liquids carry their text (≥ 4.5:1)', () => {
      expect(contrastRatio('#FFFFFF', p.cta)).toBeGreaterThanOrEqual(4.5);
      for (const l of [...p.liquid, '#FFB3AB']) for (const l2 of [l, mix(l, '#FFFFFF', 0.38)]) expect(contrastRatio(p.ink, l2)).toBeGreaterThanOrEqual(4.5);
      for (const l of [...liquidDark, '#8E1F2B']) expect(contrastRatio('#F7F6FF', l)).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('OLED keeps a true black ground in every colour', () => {
    for (const l of LOOKS) expect(lookScheme(l, 'oled').bg).toBe('#000000');
  });
  it('the web CSS has each colour in light, Dim and OLED, and a swatch for the picker', () => {
    const css = tokensCss();
    for (const l of LOOKS) {
      for (const s of [`:root[data-theme='light'][data-look='${l}'], :root[data-look='${l}'] {`, `:root:not([data-theme='light'])[data-look='${l}'] {`, `:root[data-theme='dark'][data-look='${l}'] {`, `:root[data-theme='dark'][data-look='${l}'][data-dark-style='oled'] {`, `[data-look-swatch='${l}']`]) expect(css).toContain(s);
    }
  });
});
