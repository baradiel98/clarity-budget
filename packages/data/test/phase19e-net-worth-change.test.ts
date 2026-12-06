import { describe, expect, it } from 'vitest';
import { applyOps, createAccount, createHolding, defaultSettings, emptyWorkspace, netWorthChangeLine, netWorthDirection, netWorthView, setHoldingValue, type Ctx } from '../src';
import type { WorkspaceData } from '@clarity/shared';

/**
 * Phase 19e: the arrow chip under the net worth total. Hand-worked: Checking $5,000.00 (opened Sep 1) and a house worth
 * $300,000.00 on Oct 15, so the trend starts Oct 15 at $305,000.00. Today Nov 13, 2026.
 *   house → $310,000.00 on Nov 1:  305,000 → 315,000 = up $10,000.00
 *   house → $290,000.00 on Nov 1:  305,000 → 295,000 = down $10,000.00
 */
const TODAY = '2026-11-13';
const NOW = Date.UTC(2026, 10, 13, 12);
let n = 0;
const ctxOf = (data: WorkspaceData, today = TODAY): Ctx => ({ data, now: NOW, today, newId: (p) => `${p}_${++n}` });

function setup() {
  let d = emptyWorkspace(defaultSettings(NOW));
  d = applyOps(d, createAccount(ctxOf(d, '2026-09-01'), { name: 'Checking', type: 'checking', currentBalanceCents: 500000 }).ops);
  const house = createHolding(ctxOf(d), { name: 'House', kind: 'home', valueCents: 30000000, date: '2026-10-15' });
  return { d: applyOps(d, house.ops), houseId: house.holding.id };
}

describe('net worth direction', () => {
  it('flat: no change since Oct 15', () => {
    const v = netWorthView(setup().d, TODAY);
    expect(netWorthDirection(v)).toBe('flat');
    expect(netWorthChangeLine(v)).toBe('No change since Oct 15');
  });
  it('up $10,000.00', () => {
    const { d, houseId } = setup();
    const v = netWorthView(applyOps(d, setHoldingValue(ctxOf(d), houseId, 31000000, '2026-11-01')), TODAY);
    expect(v.trend.changeCents).toBe(1000000);
    expect(netWorthDirection(v)).toBe('up');
    expect(netWorthChangeLine(v)).toBe('Up $10,000.00 since Oct 15');
  });
  it('down $10,000.00', () => {
    const { d, houseId } = setup();
    const v = netWorthView(applyOps(d, setHoldingValue(ctxOf(d), houseId, 29000000, '2026-11-01')), TODAY);
    expect(netWorthDirection(v)).toBe('down');
    expect(netWorthChangeLine(v)).toBe('Down $10,000.00 since Oct 15');
  });
  it('none: everything is dated today, so there is no trend yet', () => {
    let d = emptyWorkspace(defaultSettings(NOW));
    d = applyOps(d, createAccount(ctxOf(d), { name: 'Checking', type: 'checking', currentBalanceCents: 100 }).ops);
    const v = netWorthView(d, TODAY);
    expect(netWorthDirection(v)).toBe('none');
    expect(netWorthChangeLine(v)).toBe('Your trend starts once your values cover more than one day.');
  });
});
