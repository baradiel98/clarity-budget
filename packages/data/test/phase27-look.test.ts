import { buildDashboard } from '@clarity/engine';
import { LOOKS } from '@clarity/design-system';
import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '@clarity/shared';
import { applyOps, buildBalanceDay, buildSkyDays, defaultSettings, buildDemoWorkspace, emptyWorkspace, engineInput, LOOK_IDS, LOOK_UI, lookOf, SKY_UI, updateSettings, type Ctx } from '../src';

const NOW = Date.UTC(2026, 10, 13, 12), TODAY = '2026-11-13';
const ctxOf = (): Ctx => ({ data: emptyWorkspace(defaultSettings(NOW)), now: NOW, today: TODAY, newId: (p) => `${p}_1` });
afterEach(() => setLocale('en'));

describe('Phase 27: color', () => {
  it('no setting means Daybreak, and nothing is stored until someone chooses', () => {
    const ctx = ctxOf();
    expect(ctx.data.settings.look).toBeUndefined();
    expect(lookOf(ctx.data.settings)).toBe('daybreak');
  });
  it('each of the six is stored and read back; only that field changes; anything else is refused', () => {
    for (const look of LOOK_IDS) {
      const ctx = ctxOf();
      const d = applyOps(ctx.data, updateSettings(ctx, { look }));
      expect(lookOf(d.settings)).toBe(look);
      expect({ ...d.settings, look: undefined, updatedAt: 0 }).toEqual({ ...ctx.data.settings, look: undefined, updatedAt: 0 });
    }
    expect(() => updateSettings(ctxOf(), { look: 'beige' as never })).toThrow('Choose one of the six colors.');
  });
  it('the choices, in order, match the palettes, in both languages', () => {
    expect(LOOK_IDS).toEqual(LOOKS);
    expect(LOOK_UI.options.map((o) => o.value)).toEqual(LOOKS);
    expect(LOOK_UI.options.map((o) => o.label)).toEqual(['Daybreak', 'Lagoon', 'Blurple', 'Clear sky', 'Citrus', 'Pearl']);
    setLocale('es');
    expect(LOOK_UI.options.map((o) => o.label)).toEqual(['Amanecer', 'Laguna', 'Violeta', 'Cielo despejado', 'Cítrico', 'Perla']);
  });
});

describe('Phase 27: the days the sun travels through', () => {
  const data = buildDemoWorkspace(TODAY, NOW);
  const days = buildSkyDays(data, buildDashboard(engineInput(data, TODAY)), TODAY);
  it('one per day from today through Safe to Spend’s last day', () => {
    expect(days).toHaveLength(49); // Nov 13 to Dec 31: 18 days left in November after 12, plus 31
    expect([days[0]!.date, days[48]!.date]).toEqual(['2026-11-13', '2026-12-31']);
  });
  it('hand-worked balances: 2,871.23; −91.40 on Nov 18; +1,860.00 on Nov 19; −65.00 on Nov 22', () => {
    const on = (d: string) => days.find((x) => x.date === d)!;
    expect([on('2026-11-13').cents, on('2026-11-17').cents, on('2026-11-18').cents, on('2026-11-19').cents, on('2026-11-22').cents]).toEqual([287123, 287123, 277983, 463983, 457483]);
    expect(SKY_UI.day(on('2026-11-18'), 'USD')).toBe('Electricity ≈ −$91.40');
    expect(SKY_UI.day(on('2026-11-17'), 'USD')).toBe('Nothing scheduled.');
  });
  it('every day is the figure Balance by day gives', () => {
    for (const d of days) expect(d.cents, d.date).toBe(buildBalanceDay(data, TODAY, d.date).cashCents);
  });
  it('more than two items: two are named, the rest counted; an item without an amount says it is not counted', () => {
    const it = (label: string, cents: number | null) => ({ id: label, label, cents, estimated: false });
    expect(SKY_UI.day({ date: TODAY, cents: 0, items: [it('Rent', -100), it('Roof', null), it('A', 1), it('B', 2)] }, 'USD')).toBe('Rent −$1.00 · Roof, not counted · 2 more');
  });
});
