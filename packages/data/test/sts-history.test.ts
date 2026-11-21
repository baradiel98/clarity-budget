import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeSafeToSpend } from '@clarity/engine';
import { createNobleProvider } from '@clarity/security/noble';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { TABLES, type WorkspaceData } from '@clarity/shared';
import {
  addTransaction, adjustBalance, applyOps, compareSafeToSpend, createRecurring, dailySnapshotOps, deleteTransaction, engineInput, MemoryAdapter,
  setOccurrenceException, SNAPSHOT_KEEP_DAYS, stsSnapshotValue, updateAccount, updateSettings, updateTransaction, WorkspaceStore, type Ctx, type Op,
} from '../src';
import { askWorkspace } from '../../ask/test/fixture';

/**
 * Phase 8E: Safe to Spend saved once a day with its inputs, and compared later. Records: packages/ask/test/fixture.ts.
 * The figure is saved on Mon, Nov 16 and compared on Tue, Nov 17. Hand-worked from the fixture: Safe to Spend
 * $812.50 = lowest point on Fri, Nov 20 (1,015.00 − Electricity 90.00 estimated on Nov 18 − planned Costco 100.00) −
 * 12.50 owed on the Rewards Visa (set aside); no reserve. Every change below moves that figure by a known amount.
 */
const NOW16 = Date.UTC(2026, 10, 16, 9, 14);
const NOW17 = Date.UTC(2026, 10, 17, 12);
let n = 0;
const ctx = (data: WorkspaceData, today: string, now = NOW17): Ctx => ({ data, now, today, newId: (p) => `${p}_t${++n}` });
const saved16 = (): WorkspaceData => { const d = askWorkspace(); return applyOps(d, dailySnapshotOps(ctx(d, '2026-11-16', NOW16))); };
const change = (d: WorkspaceData, f: (c: Ctx) => Op[] | { ops: Op[] }) => { const r = f(ctx(d, '2026-11-17')); return applyOps(d, Array.isArray(r) ? r : r.ops); };
const cmp = (d: WorkspaceData) => { const c = compareSafeToSpend(d, '2026-11-17', 'previous_day'); if (c.state !== 'ok') throw new Error(c.state); return c; };

describe('saving the figure', () => {
  it('once a day, from saved data, with the exact inputs; ids, dates and cents only', () => {
    const d = saved16();
    expect(d.stsSnapshots).toHaveLength(1);
    const s = d.stsSnapshots[0]!;
    expect(s).toMatchObject({ v: 1, day: '2026-11-16', takenAt: NOW16, currency: 'USD', scope: 'spendable_cash', accountIds: ['chk', 'joint'], cents: 81250, lowDate: '2026-11-20', lowKind: 'day', cardSetAsideCents: 1250, availableCashCents: 101500, reserveCents: 0, horizonEnd: '2026-12-31' });
    expect(s.events.find((e) => e.key === 'occ:r_elec:2026-11-18')).toEqual({ key: 'occ:r_elec:2026-11-18', date: '2026-11-18', cents: -9000, basis: 'estimated' });
    expect(s.events.find((e) => e.key === 'tx:t13')).toEqual({ key: 'tx:t13', date: '2026-11-20', cents: -10000, basis: 'planned' });
    // no names or descriptions: none of the payees or account names appear in the saved figure
    expect(JSON.stringify(s)).not.toMatch(/Costco|Rent|Electricity|Paycheck|Everyday|Joint Checking|Café|Bistro/);
    // a second open the same day saves nothing; the first figure of the day is kept
    expect(dailySnapshotOps(ctx(change(d, (c) => addTransaction(c, { kind: 'expense', accountId: 'chk', date: '2026-11-16', amountCents: 100, merchant: 'X', categoryId: null })), '2026-11-16'))).toEqual([]);
  });

  it('kept for 35 days: older figures are removed when the day’s figure is saved', () => {
    let d = askWorkspace();
    for (const day of ['2026-10-01', '2026-10-12', '2026-10-13', '2026-11-16']) d = applyOps(d, dailySnapshotOps(ctx(d, day)));
    expect(d.stsSnapshots.map((x) => x.day)).toEqual(['2026-10-12', '2026-10-13', '2026-11-16']); // Oct 1 is more than 35 days before Nov 16
    const next = applyOps(d, dailySnapshotOps(ctx(d, '2026-11-17')));
    expect(next.stsSnapshots.map((x) => x.day)).toEqual(['2026-10-13', '2026-11-16', '2026-11-17']); // Nov 17 − 35 days = Oct 13
    expect(SNAPSHOT_KEEP_DAYS).toBe(35);
  });

  it('Safe to Spend itself is unchanged: the engine never reads the saved figures', () => {
    const d = saved16();
    expect(computeSafeToSpend(engineInput(d, '2026-11-17'))).toEqual(computeSafeToSpend(engineInput(askWorkspace(), '2026-11-17')));
    expect(stsSnapshotValue(d, '2026-11-17').cents).toBe(81250);
  });
});

describe('what changed (saved Nov 16, compared Nov 17)', () => {
  it('nothing changed but the day: $0.00, the parts add up', () => {
    const c = cmp(saved16());
    expect([c.differenceCents, c.exact, c.unexplainedCents, c.cash.traced, c.events]).toEqual([0, true, 0, [], []]);
  });

  it('transactions: added (−40.00), edited (Costco 30.00 → 50.00: −20.00), deleted (+30.00); pending kept as pending', () => {
    const added = cmp(change(saved16(), (c) => addTransaction(c, { kind: 'expense', accountId: 'chk', date: '2026-11-17', amountCents: 4000, merchant: 'Garage', categoryId: null, status: 'pending' })));
    expect([added.differenceCents, added.exact]).toEqual([-4000, true]);
    expect(added.cash.traced).toEqual([expect.objectContaining({ change: 'added', cents: -4000, accountId: 'chk', pending: true })]);
    const t12 = askWorkspace().transactions.find((t) => t.id === 't12')!;
    const edited = cmp(change(saved16(), (c) => updateTransaction(c, 't12', { kind: 'expense', accountId: 'chk', date: t12.date, amountCents: 5000, merchant: 'Costco', categoryId: 'groc' })));
    expect([edited.differenceCents, edited.exact, edited.cash.traced]).toEqual([-2000, true, [expect.objectContaining({ id: 't12', change: 'edited', cents: -2000 })]]);
    const deleted = cmp(change(saved16(), (c) => deleteTransaction(c, 't12')));
    expect([deleted.differenceCents, deleted.exact, deleted.cash.traced]).toEqual([3000, true, [expect.objectContaining({ id: 't12', change: 'deleted', cents: 3000 })]]);
  });

  it('scheduled items: added (a $50.00 bill on Nov 19: −50.00), moved past the payday (Electricity to Nov 26: +90.00), amount changed (to $150.00: −60.00), skipped (+90.00); estimates stay estimates', () => {
    const added = cmp(change(saved16(), (c) => createRecurring(c, { name: 'Dentist', kind: 'bill', accountId: 'chk', categoryId: null, schedule: { freq: 'once', date: '2026-11-19' }, amount: { type: 'fixed', cents: 5000 } })));
    expect([added.differenceCents, added.exact]).toEqual([-5000, true]);
    expect(added.events).toEqual([expect.objectContaining({ change: 'added', lowEffectCents: -5000, after: expect.objectContaining({ date: '2026-11-19', basis: 'scheduled' }) })]);
    const occ = { recurringId: 'r_elec', originalDate: '2026-11-18' };
    const moved = cmp(change(saved16(), (c) => setOccurrenceException(c, occ, 'move', { newDate: '2026-11-26' })));
    expect([moved.differenceCents, moved.exact]).toEqual([9000, true]);
    expect(moved.events).toEqual([expect.objectContaining({ key: 'occ:r_elec:2026-11-18', change: 'moved', lowEffectCents: 9000, before: expect.objectContaining({ date: '2026-11-18', basis: 'estimated' }), after: expect.objectContaining({ date: '2026-11-26' }) })]);
    const amount = cmp(change(saved16(), (c) => setOccurrenceException(c, occ, 'override', { amountCents: 15000 })));
    expect([amount.differenceCents, amount.exact, amount.events[0]!.change, amount.events[0]!.lowEffectCents]).toEqual([-6000, true, 'amount', -6000]);
    const skipped = cmp(change(saved16(), (c) => setOccurrenceException(c, occ, 'skip')));
    expect([skipped.differenceCents, skipped.exact, skipped.events[0]!.change, skipped.events[0]!.lowEffectCents]).toEqual([9000, true, 'removed', 9000]);
  });

  it('a pending card payment: cash −12.50, nothing left to set aside for the card: $0.00 overall, and the parts say so', () => {
    const c = cmp(change(saved16(), (x) => [
      { t: 'put', table: 'transactions', value: { id: 'p1', accountId: 'chk', date: '2026-11-17', amountCents: -1250, kind: 'transfer', status: 'pending', merchant: 'Card payment', categoryId: null, notes: '', transferGroupId: 'gp', provenance: { source: 'manual' }, createdAt: x.now, updatedAt: x.now } },
      { t: 'put', table: 'transactions', value: { id: 'p2', accountId: 'card', date: '2026-11-17', amountCents: 1250, kind: 'transfer', status: 'pending', merchant: 'Card payment', categoryId: null, notes: '', transferGroupId: 'gp', provenance: { source: 'manual' }, createdAt: x.now, updatedAt: x.now } },
    ]));
    expect([c.differenceCents, c.cash.differenceCents, c.cardSetAside, c.exact]).toEqual([0, -1250, { before: 1250, now: 0 }, true]);
    expect(c.cash.traced).toEqual([expect.objectContaining({ id: 'p1', change: 'added', cents: -1250, pending: true })]);
  });

  it('a balance confirmation adds its adjustment as a recorded change (posted 875.00 → 900.00: +25.00)', () => {
    const c = cmp(change(saved16(), (x) => adjustBalance(x, 'chk', 90000, 'Bank statement')));
    expect(c.differenceCents).toBe(2500);
    expect(c.cash.traced).toEqual([expect.objectContaining({ change: 'added', cents: 2500 })]);
    expect([c.exact, c.cash.untracedCents]).toEqual([true, 0]);
  });

  it('the reserve, and which accounts count: each is its own change, never a transaction', () => {
    const reserve = cmp(change(saved16(), (x) => updateSettings(x, { minReserveCents: 10000 })));
    expect([reserve.differenceCents, reserve.reserve, reserve.exact]).toEqual([-10000, { before: 0, now: 10000 }, true]);
    const scope = cmp(change(saved16(), (x) => updateAccount(x, 'joint', { spendable: false })));
    expect(scope.differenceCents).toBe(-20000); // Joint's $200.00 no longer counted
    expect(scope.cash.accounts).toContainEqual({ accountId: 'joint', before: 20000, now: null });
    expect([scope.cash.scopeCents, scope.cash.traced, scope.cash.untracedCents, scope.exact]).toEqual([-20000, [], 0, true]);
  });

  it('a planned transaction that is now recorded moves from the forecast to the balances (net $0.00)', () => {
    // compared on Nov 20, the planned Costco (Nov 20) is now dated today: recorded
    const d = saved16();
    const c = compareSafeToSpend(d, '2026-11-20', 'previous_day');
    if (c.state !== 'ok') throw new Error(c.state);
    expect(c.cash.traced).toContainEqual(expect.objectContaining({ id: 't13', change: 'was_planned', cents: -10000 }));
    expect(c.events).toContainEqual(expect.objectContaining({ key: 'tx:t13', change: 'removed' }));
  });

  it('nothing to compare with: none saved, none old enough, or another currency; never a rebuilt figure', () => {
    expect(compareSafeToSpend(askWorkspace(), '2026-11-17', 'previous_day')).toEqual({ state: 'none', reason: 'no_snapshot', earliestDay: null });
    expect(compareSafeToSpend(saved16(), '2026-11-17', 'week')).toEqual({ state: 'none', reason: 'none_old_enough', earliestDay: '2026-11-16' });
    expect(compareSafeToSpend(saved16(), '2026-11-16', 'previous_day')).toMatchObject({ state: 'none' }); // today's own figure isn't "earlier"
    const eur = saved16();
    eur.stsSnapshots[0] = { ...eur.stsSnapshots[0]!, currency: 'EUR' };
    expect(compareSafeToSpend(eur, '2026-11-17', 'previous_day')).toMatchObject({ state: 'not_comparable', reason: 'currency' });
    // a week: the latest saved at least 7 days before
    let w = askWorkspace();
    for (const day of ['2026-11-09', '2026-11-10', '2026-11-16']) w = applyOps(w, dailySnapshotOps(ctx(w, day)));
    expect(compareSafeToSpend(w, '2026-11-17', 'week')).toMatchObject({ state: 'ok', before: { day: '2026-11-10' } });
  });
});

describe('stored with the workspace, encrypted', () => {
  const noble = createNobleProvider((k) => new Uint8Array(randomBytes(k)));
  const web = createWebCryptoProvider(globalThis.crypto);
  const PASS = 'correct horse battery';
  async function storeWith(provider = noble) {
    const adapter = new MemoryAdapter();
    const { store, recoveryKey } = await WorkspaceStore.create(adapter, provider, PASS, { withRecoveryKey: true, now: NOW16 });
    const d = askWorkspace();
    const ops: Op[] = [];
    for (const t of TABLES) if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: d.settings }); else for (const v of d[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
    await store.apply(ops, { now: NOW16 });
    await store.apply(dailySnapshotOps(store.ctx(NOW16, '2026-11-16')), { now: NOW16 });
    return { adapter, store, recoveryKey: recoveryKey! };
  }
  const byId = (xs: readonly { id: string }[]) => { expect(new Set(xs.map((x) => x.id)).size).toBe(xs.length); return Object.fromEntries(xs.map((x) => [x.id, x])); };

  it('survives lock → unlock (a restart reads the same rows); nothing readable in storage or backups', async () => {
    const { adapter, store } = await storeWith();
    const snap = store.data.stsSnapshots;
    expect(snap).toHaveLength(1);
    store.lock();
    const again = await WorkspaceStore.unlock(adapter, noble, { passphrase: PASS });
    expect(byId(again.data.stsSnapshots)).toEqual(byId(snap));
    const rows = JSON.stringify(await adapter.loadRows());
    expect(rows).not.toMatch(/81250|spendable_cash|occ:r_elec/); // values only inside the ciphertext
    const backup = await again.exportBackup('test', NOW17);
    expect(backup).not.toMatch(/81250|spendable_cash|occ:r_elec|Costco/);
  });

  it('backup → restore keeps them, web → mobile and back; restoring an older backup brings its own; wipe removes them', async () => {
    const { store, recoveryKey } = await storeWith(web);
    const backup = await store.exportBackup('web', NOW16);
    const phone = await WorkspaceStore.restoreBackup(new MemoryAdapter('phone'), noble, backup, { recoveryKey });
    expect(byId(phone.data.stsSnapshots)).toEqual(byId(store.data.stsSnapshots));
    const webAgain = await WorkspaceStore.restoreBackup(new MemoryAdapter('web2'), web, await phone.exportBackup('android', NOW16), { passphrase: PASS });
    expect(byId(webAgain.data.stsSnapshots)).toEqual(byId(store.data.stsSnapshots));
    // the restored figure compares as before
    expect(compareSafeToSpend(webAgain.data, '2026-11-17', 'previous_day')).toMatchObject({ state: 'ok', differenceCents: 0 });
    const adapter = new MemoryAdapter('wiped');
    const w = await WorkspaceStore.restoreBackup(adapter, noble, backup, { passphrase: PASS });
    await w.wipe();
    expect(await adapter.loadRows()).toEqual([]);
  });
});
