import { describe, expect, it } from 'vitest';
import { buildDashboard } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import {
  addTransaction, applyOps, archiveAccount, closeHolding, createAccount, createHolding, defaultSettings, deleteHolding, emptyWorkspace, engineInput,
  holdingValueAt, inverseOps, netWorthView, removeHoldingValue, renameHolding, restoreHolding, setHoldingValue, type Ctx,
} from '../src';

/**
 * Phase 19a: net worth. Every expected figure below is worked out by hand in the comments.
 * Setup: Checking opened Sep 1 with $5,000.00; Visa opened Sep 1 owing $1,000.00; a house worth $300,000.00 and a
 * mortgage of $250,000.00 both added with values dated Oct 15. Today is Nov 13, 2026.
 */
const TODAY = '2026-11-13';
const NOW = Date.UTC(2026, 10, 13, 12);
let seq = 0;
const ctxOf = (data: WorkspaceData, today = TODAY): Ctx => ({ data, now: NOW, today, newId: (p) => `${p}_${++seq}` });

function setup() {
  let data = emptyWorkspace(defaultSettings(NOW));
  const checking = createAccount(ctxOf(data, '2026-09-01'), { name: 'Checking', type: 'checking', currentBalanceCents: 500000 });
  data = applyOps(data, checking.ops);
  const visa = createAccount(ctxOf(data, '2026-09-01'), { name: 'Visa', type: 'credit_card', currentBalanceCents: 100000 });
  data = applyOps(data, visa.ops);
  const house = createHolding(ctxOf(data), { name: 'House', kind: 'home', valueCents: 30000000, date: '2026-10-15' });
  data = applyOps(data, house.ops);
  const mortgage = createHolding(ctxOf(data), { name: 'Mortgage', kind: 'mortgage', valueCents: 25000000, date: '2026-10-15' });
  data = applyOps(data, mortgage.ops);
  return { data, checkingId: checking.account.id, visaId: visa.account.id, houseId: house.holding.id, mortgageId: mortgage.holding.id };
}

describe('net worth today', () => {
  it('adds bank accounts and holdings, subtracts card debt and loans', () => {
    const v = netWorthView(setup().data, TODAY);
    // assets: 5,000 + 300,000 = 305,000.00; debts: 1,000 + 250,000 = 251,000.00; net 54,000.00
    expect(v.assetsCents).toBe(30500000);
    expect(v.debtsCents).toBe(25100000);
    expect(v.netCents).toBe(5400000);
    // cash and cards only: 5,000 − 1,000
    expect(v.liquidCents).toBe(400000);
    expect(v.groups.map((g) => [g.key, g.side, g.cents])).toEqual([
      ['cash', 'asset', 500000],
      ['home', 'asset', 30000000],
      ['cards', 'debt', 100000],
      ['mortgage', 'debt', 25000000],
    ]);
    expect(v.groups.find((g) => g.key === 'home')!.items[0]).toMatchObject({ name: 'House', cents: 30000000, asOf: '2026-10-15', stale: false });
    expect(v.empty).toBe(false);
  });

  it('holdings never change Safe to Spend', () => {
    const { data } = setup();
    const without = { ...data, holdings: [] };
    expect(buildDashboard(engineInput(data, TODAY)).safeToSpend.cents).toBe(buildDashboard(engineInput(without, TODAY)).safeToSpend.cents);
  });

  it('a recorded expense lowers net worth by exactly its amount', () => {
    const { data, checkingId } = setup();
    const next = applyOps(data, addTransaction(ctxOf(data), { kind: 'expense', accountId: checkingId, date: '2026-11-10', amountCents: 20000, merchant: 'Shop', categoryId: null }).ops);
    expect(netWorthView(next, TODAY).netCents).toBe(5400000 - 20000);
  });

  it('an empty workspace says so', () => {
    const v = netWorthView(emptyWorkspace(defaultSettings(NOW)), TODAY);
    expect(v).toMatchObject({ empty: true, netCents: 0, assetsCents: 0, debtsCents: 0, groups: [] });
    expect(v.trend.points).toEqual([]);
  });

  it('an overdrawn account is a negative asset; a card in credit is a negative debt', () => {
    let data = emptyWorkspace(defaultSettings(NOW));
    data = applyOps(data, createAccount(ctxOf(data), { name: 'Checking', type: 'checking', currentBalanceCents: -5000 }).ops);
    data = applyOps(data, createAccount(ctxOf(data), { name: 'Visa', type: 'credit_card', currentBalanceCents: -2000 }).ops); // in credit by $20
    const v = netWorthView(data, TODAY);
    // assets −50.00; debts −20.00; net −50 − (−20) = −30.00
    expect([v.assetsCents, v.debtsCents, v.netCents]).toEqual([-5000, -2000, -3000]);
  });

  it('archived accounts follow the app-wide rule: debt stays counted, a positive balance does not', () => {
    let data = emptyWorkspace(defaultSettings(NOW));
    const a = createAccount(ctxOf(data), { name: 'Old card', type: 'credit_card', currentBalanceCents: 30000 });
    data = applyOps(data, a.ops);
    const b = createAccount(ctxOf(data), { name: 'Old savings', type: 'savings', currentBalanceCents: 70000 });
    data = applyOps(data, b.ops);
    data = applyOps(data, archiveAccount(ctxOf(data), a.account.id));
    data = applyOps(data, archiveAccount(ctxOf(data), b.account.id));
    const v = netWorthView(data, TODAY);
    expect(v.netCents).toBe(-30000);
    expect(v.groups.flatMap((g) => g.items)).toEqual([{ id: a.account.id, source: 'account', name: 'Old card', cents: 30000, archived: true }]);
  });

  it('another currency is left out and named, never converted', () => {
    const { data } = setup();
    const euro = { ...createHolding(ctxOf(data), { name: 'Flat in Lisbon', kind: 'home', valueCents: 9000000 }).holding, currency: 'EUR' };
    const v = netWorthView({ ...data, holdings: [...data.holdings, euro] }, TODAY);
    expect(v.netCents).toBe(5400000);
    expect(v.otherCurrency).toEqual(['Flat in Lisbon']);
  });
});

describe('net worth trend', () => {
  it('starts on the day every item has a known value; weekly points to today; last point equals today’s figure', () => {
    const v = netWorthView(setup().data, TODAY);
    // since = latest of Sep 1, Sep 1, Oct 15, Oct 15 = Oct 15; 29 days, so weekly
    expect(v.trend.points.map((p) => p.date)).toEqual(['2026-10-15', '2026-10-22', '2026-10-29', '2026-11-05', '2026-11-12', '2026-11-13']);
    expect(v.trend.points.every((p) => p.netCents === 5400000)).toBe(true);
    expect(v.trend.since).toBe('2026-10-15');
    expect(v.trend.changeCents).toBe(0);
    expect(v.trend.points.at(-1)!.netCents).toBe(v.netCents);
  });

  it('a mortgage paid down on Nov 1 shows from the first point after it', () => {
    const { data, mortgageId } = setup();
    const next = applyOps(data, setHoldingValue(ctxOf(data), mortgageId, 24900000, '2026-11-01'));
    const v = netWorthView(next, TODAY);
    // Oct 15–29: 54,000.00; Nov 5 onward: 300,000 + 5,000 − 1,000 − 249,000 = 55,000.00
    expect(v.trend.points.map((p) => p.netCents)).toEqual([5400000, 5400000, 5400000, 5500000, 5500000, 5500000]);
    expect(v.trend.changeCents).toBe(100000);
  });

  it('no trend when everything was added today', () => {
    let data = emptyWorkspace(defaultSettings(NOW));
    data = applyOps(data, createHolding(ctxOf(data), { name: 'Car', kind: 'vehicle', valueCents: 1200000 }).ops);
    const v = netWorthView(data, TODAY);
    expect(v.trend).toEqual({ points: [], since: null, changeCents: null });
    expect(v.netCents).toBe(1200000);
  });

  it('over about two months: month ends between the first date and today', () => {
    let data = emptyWorkspace(defaultSettings(NOW));
    data = applyOps(data, createHolding(ctxOf(data), { name: '401(k)', kind: 'retirement', valueCents: 10000000, date: '2026-06-10' }).ops);
    const id = data.holdings[0]!.id;
    data = applyOps(data, setHoldingValue(ctxOf(data), id, 11000000, '2026-09-30'));
    const v = netWorthView(data, TODAY);
    expect(v.trend.points).toEqual([
      { date: '2026-06-10', netCents: 10000000 },
      { date: '2026-06-30', netCents: 10000000 },
      { date: '2026-07-31', netCents: 10000000 },
      { date: '2026-08-31', netCents: 10000000 },
      { date: '2026-09-30', netCents: 11000000 },
      { date: '2026-10-31', netCents: 11000000 },
      { date: '2026-11-13', netCents: 11000000 },
    ]);
    expect(v.trend.changeCents).toBe(1000000);
  });
});

describe('holding commands', () => {
  it('a value on the same date replaces the old one; values stay sorted', () => {
    const { data, houseId } = setup();
    let next = applyOps(data, setHoldingValue(ctxOf(data), houseId, 31000000, '2026-11-01'));
    next = applyOps(next, setHoldingValue(ctxOf(next), houseId, 29000000, '2026-09-01'));
    next = applyOps(next, setHoldingValue(ctxOf(next), houseId, 31500000, '2026-11-01'));
    const h = next.holdings.find((x) => x.id === houseId)!;
    expect(h.values.map((v) => [v.date, v.cents])).toEqual([['2026-09-01', 29000000], ['2026-10-15', 30000000], ['2026-11-01', 31500000]]);
    expect(holdingValueAt(h, '2026-08-31')).toBeNull();
    expect(holdingValueAt(h, '2026-10-31')).toBe(30000000);
    expect(holdingValueAt(h, TODAY)).toBe(31500000);
  });

  it('rejects bad input with plain messages', () => {
    const { data, houseId, mortgageId } = setup();
    const c = ctxOf(data);
    expect(() => createHolding(c, { name: '  ', kind: 'home', valueCents: 1 })).toThrow('Give it a name.');
    expect(() => createHolding(c, { name: 'X', kind: 'home', valueCents: -1 })).toThrow('Enter a value of 0 or more.');
    expect(() => setHoldingValue(c, mortgageId, -1)).toThrow('Enter how much is still owed (0 or more).');
    expect(() => setHoldingValue(c, houseId, 1, '2026-11-14')).toThrow('The date can’t be in the future.');
    expect(() => setHoldingValue(c, houseId, 1.5)).toThrow('Enter a valid amount.');
    expect(() => removeHoldingValue(c, houseId, '2026-10-15')).toThrow('This is its only value. Remove the item instead.');
    expect(() => renameHolding(c, houseId, '')).toThrow('Give it a name.');
  });

  it('sold or paid off: 0 from that date, hidden, past trend unchanged; restore shows it again', () => {
    const { data, houseId, mortgageId } = setup();
    let next = applyOps(data, closeHolding(ctxOf(data), mortgageId, '2026-11-05'));
    const v = netWorthView(next, TODAY);
    // today: 305,000 − 1,000 = 304,000.00; before Nov 5 the mortgage still counted
    expect(v.netCents).toBe(30400000);
    expect(v.groups.some((g) => g.key === 'mortgage')).toBe(false);
    expect(v.closed.map((h) => h.name)).toEqual(['Mortgage']);
    expect(v.trend.points.map((p) => p.netCents)).toEqual([5400000, 5400000, 5400000, 30400000, 30400000, 30400000]);
    expect(() => closeHolding(ctxOf(data), houseId, '2026-10-01')).toThrow('It has a value recorded after that date. Choose a later date.');
    next = applyOps(next, restoreHolding(ctxOf(next), mortgageId));
    expect(netWorthView(next, TODAY).groups.find((g) => g.key === 'mortgage')!.items[0]!.cents).toBe(0);
  });

  it('delete removes it completely, and undo (inverse ops) brings it back exactly', () => {
    const { data, houseId } = setup();
    const ops = deleteHolding(ctxOf(data), houseId);
    const after = applyOps(data, ops);
    expect(netWorthView(after, TODAY).netCents).toBe(5400000 - 30000000);
    // same records, field for field (undo re-adds it at the end of the list; saved data is ordered by creation on load)
    const byId = (l: typeof data.holdings) => [...l].sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(byId(applyOps(after, inverseOps(data, ops)).holdings)).toEqual(byId(data.holdings));
  });

  it('a value older than 90 days is marked stale', () => {
    let data = emptyWorkspace(defaultSettings(NOW));
    data = applyOps(data, createHolding(ctxOf(data), { name: 'Car', kind: 'vehicle', valueCents: 1, date: '2026-08-14' }).ops); // 91 days before Nov 13
    data = applyOps(data, createHolding(ctxOf(data), { name: 'Bike', kind: 'vehicle', valueCents: 1, date: '2026-08-15' }).ops); // 90 days
    const items = netWorthView(data, TODAY).groups[0]!.items;
    expect(items.map((i) => [i.name, i.stale])).toEqual([['Bike', false], ['Car', true]]);
  });
});

describe('storage: holdings are encrypted like every other table', () => {
  it('saved, reloaded, backed up and restored on the other crypto provider; names and values only in ciphertext', async () => {
    const { randomBytes } = await import('node:crypto');
    const { createNobleProvider } = await import('@clarity/security/noble');
    const { createWebCryptoProvider } = await import('@clarity/security/webcrypto');
    const { MemoryAdapter, WorkspaceStore } = await import('../src');
    const noble = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
    const web = createWebCryptoProvider(globalThis.crypto);
    const PASS = 'correct horse battery';
    const adapter = new MemoryAdapter();
    const { store, recoveryKey } = await WorkspaceStore.create(adapter, web, PASS, { withRecoveryKey: true, now: NOW });
    expect(store.data.holdings).toEqual([]);
    await store.apply(createHolding(store.ctx(NOW, TODAY), { name: 'Lakeview Condo', kind: 'home', valueCents: 41234567 }).ops, { undoLabel: 'Add asset', now: NOW });
    const stored = JSON.stringify([...adapter.rows.values()]);
    expect(stored).not.toContain('Lakeview');
    expect(stored).not.toContain('41234567');
    const again = await WorkspaceStore.unlock(adapter, web, { passphrase: PASS });
    expect(again.data.holdings).toEqual(store.data.holdings);
    const backup = await store.exportBackup('web', NOW);
    expect(backup).not.toContain('Lakeview');
    const phone = await WorkspaceStore.restoreBackup(new MemoryAdapter('phone'), noble, backup, { recoveryKey: recoveryKey! });
    expect(phone.data.holdings).toEqual(store.data.holdings);
  });
});
