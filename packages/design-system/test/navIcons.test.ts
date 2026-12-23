import { describe, expect, it } from 'vitest';
import { NAV_ICONS, NAV_ICON_SOFT } from '../src/navIcons';

describe('the tabs’ icons', () => {
  it('has one for each tab: lines, with one light tint behind them', () => {
    expect(Object.keys(NAV_ICONS)).toEqual(['home', 'transactions', 'budget', 'planning', 'reports']);
    for (const shapes of Object.values(NAV_ICONS)) {
      expect(shapes.filter((s) => s.soft)).toHaveLength(1);
      expect(shapes.some((s) => !s.soft)).toBe(true);
    }
    const all = Object.values(NAV_ICONS).map((i) => i.map((s) => s.d).join(' '));
    expect(new Set(all).size).toBe(all.length);
    expect(NAV_ICON_SOFT).toBeLessThan(0.5);
  });
});
