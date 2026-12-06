import { describe, expect, it } from 'vitest';
import { applyOps, BAR_STYLE_UI, barStyleOf, defaultSettings, emptyWorkspace, updateSettings, type Ctx } from '../src';

const NOW = Date.UTC(2026, 10, 13, 12);
const ctxOf = (): Ctx => {
  const data = emptyWorkspace(defaultSettings(NOW));
  return { data, now: NOW, today: '2026-11-13', newId: (p) => `${p}_1` };
};

describe('Phase 19d: bar style', () => {
  it('older workspaces (no field) are Liquid; nothing is stored until someone chooses', () => {
    const ctx = ctxOf();
    expect(ctx.data.settings.barStyle).toBeUndefined();
    expect(barStyleOf(ctx.data.settings)).toBe('liquid');
  });

  it('Classic is stored and read back; only that field changes', () => {
    const ctx = ctxOf();
    const d = applyOps(ctx.data, updateSettings(ctx, { barStyle: 'classic' }));
    expect(barStyleOf(d.settings)).toBe('classic');
    expect({ ...d.settings, barStyle: undefined, updatedAt: 0 }).toEqual({ ...ctx.data.settings, barStyle: undefined, updatedAt: 0 });
  });

  it('anything else is refused', () => {
    expect(() => updateSettings(ctxOf(), { barStyle: 'glass' as never })).toThrow('Choose Liquid or Classic.');
  });

  it('the choices both apps show, in order', () => {
    expect(BAR_STYLE_UI.label).toBe('Bar style');
    expect(BAR_STYLE_UI.options.map((o) => o.label)).toEqual(['Liquid', 'Classic']);
  });
});
