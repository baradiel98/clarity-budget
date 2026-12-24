import { beforeEach, describe, expect, it } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import {
  addPerson, addTransaction, createAccount, createHolding, createRecurring, dailySnapshotOps, deleteRecurring, deleteTransaction, MemoryAdapter, onboard,
  recordPaymentReturn, removePerson, setAccountOwner, setHoldingOwner, setOccurrenceException, StaleDataError, UndoError, updateSettings, updateTransaction, WorkspaceStore, type Ctx, type Op,
} from '../src';

/**
 * Phase 54: four faults an audit (12C) found. Undoing "the newest change" reached past changes that offer no Undo; an undo
 * could leave a record without the one it belongs to; a deleted scheduled item could still be skipped or moved; and a
 * change waiting its turn when the app locked was thrown away. The saved copy is read again from storage each time.
 */
const crypto_ = createWebCryptoProvider(globalThis.crypto);
const PASS = 'correct horse battery';
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';

class HeldAdapter extends MemoryAdapter {
  private held: { reached: () => void; open: Promise<void> } | null = null;
  fail = false;
  hold() {
    let release!: () => void;
    let reached!: () => void;
    const at = new Promise<void>((r) => { reached = r; });
    this.held = { reached, open: new Promise<void>((r) => { release = r; }) };
    return { at, release };
  }
  override async writeRowsIfRevision(...a: Parameters<MemoryAdapter['writeRowsIfRevision']>) {
    const h = this.held;
    this.held = null;
    if (h) { h.reached(); await h.open; }
    if (this.fail) { this.fail = false; throw new Error('disk full'); }
    return super.writeRowsIfRevision(...a);
  }
}

let disk: HeldAdapter;
let s: WorkspaceStore;
let checking: string;
let card: string;
beforeEach(async () => {
  disk = new HeldAdapter();
  s = (await WorkspaceStore.create(disk, crypto_, PASS, { withRecoveryKey: false, now: NOW })).store;
  await s.apply(onboard(s.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
  await change((c) => createAccount(c, { name: 'Visa', type: 'credit_card', currentBalanceCents: 50_000, spendable: false }));
  checking = s.data.accounts.find((a) => a.type === 'checking')!.id;
  card = s.data.accounts.find((a) => a.type === 'credit_card')!.id;
});
/** As both apps save (`useRun`): worked out when its turn comes. */
const change = (fn: (c: Ctx) => Op[] | { ops: Op[] }, undoLabel?: string) =>
  s.apply(() => { const r = fn(s.ctx(NOW, TODAY)); return Array.isArray(r) ? r : r.ops; }, undoLabel ? { undoLabel } : {});
const saved = async () => (await WorkspaceStore.unlock(disk, crypto_, { passphrase: PASS })).data;
const reserve = (cents: number) => (c: Ctx) => updateSettings(c, { minReserveCents: cents });
const purchase = (merchant: string) => (c: Ctx) => addTransaction(c, { kind: 'expense', accountId: checking, amountCents: 650, date: TODAY, merchant, categoryId: null });
const payCard = (cents = 20_000) => (c: Ctx) => addTransaction(c, { kind: 'transfer', accountId: checking, toAccountId: card, amountCents: cents, date: '2026-11-10', merchant: 'Card payment', categoryId: null });
const leg = () => s.data.transactions.find((t) => t.merchant === 'Card payment' && t.accountId === checking)!;
const giveBack = (cents: number) => (c: Ctx) => recordPaymentReturn(c, { paymentLegId: leg().id, accountId: checking, amountCents: cents, date: '2026-11-15' });
const rent = (c: Ctx) => createRecurring(c, { name: 'Rent', kind: 'bill', accountId: checking, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 28, anchor: '2026-11-28' }, amount: { type: 'fixed', cents: 90_000 }, startDate: '2026-11-01' });
const merchants = () => s.data.transactions.map((t) => t.merchant);
/** Refused with a reason, and nothing changed, on screen or in storage. */
const refused = async (p: () => Promise<unknown>, why: RegExp) => {
  const was = structuredClone(s.data);
  const err = await p().then(() => null, (e: Error) => e);
  expect(err).toBeInstanceOf(UndoError);
  expect(err!.message).toMatch(why);
  expect(s.data).toEqual(was);
  expect(new Set((await saved()).transactions.map((t) => t.id))).toEqual(new Set(was.transactions.map((t) => t.id)));
};

describe('1. undoing the newest change (Ctrl+Z) never reaches past it', () => {
  it('a newer change without an Undo: refused, the older one stays; its own Undo button still works', async () => {
    await change(purchase('Shop'), 'Added Shop');
    const button = s.canUndo;
    await change(reserve(50_000));
    await refused(() => s.undo(), /newest change/);
    await s.undo(button);
    expect(merchants()).not.toContain('Shop');
    expect((await saved()).settings.minReserveCents).toBe(50_000);
  });

  it('one after another: stops at the change in between, also when the entry on top was undone first', async () => {
    await change(purchase('First'), 'First');
    await change(reserve(50_000));
    await change(purchase('Second'), 'Second');
    expect(await s.undo()).toBe('Second');
    await refused(() => s.undo(), /newest change/);
    expect(merchants()).toContain('First');
  });

  it('two entries under it: undoing the upper one with its button does not open the way to the lower one', async () => {
    await change(purchase('First'), 'First');
    await change(purchase('Second'), 'Second');
    const second = s.canUndo;
    await change(reserve(50_000));
    await s.undo(second);
    await refused(() => s.undo(), /newest change/);
    expect(merchants()).toContain('First');
  });

  it('what the app records by itself (the daily record, a finished backup) and a refused or empty change do not count', async () => {
    await change(purchase('Shop'), 'Added Shop');
    await s.apply(() => dailySnapshotOps(s.ctx(NOW, TODAY)), { own: true });
    expect(s.data.stsSnapshots.length).toBeGreaterThan(0);
    await s.confirmBackup({ madeAt: NOW + 1, changes: 1 }, NOW + 2);
    await change(() => []);
    disk.fail = true;
    await expect(change(reserve(70_000))).rejects.toThrow('disk full');
    expect(await s.undo()).toBe('Added Shop');
    expect(merchants()).not.toContain('Shop');
  });

  it('two in a row, with nothing in between, both go back', async () => {
    await change(purchase('First'), 'First');
    await change(purchase('Second'), 'Second');
    await s.undo();
    await s.undo();
    expect(s.data.transactions).toEqual([]);
    expect(await s.undo()).toBeNull();
  });
});

describe('2. an undo never leaves a record without the one it belongs to', () => {
  const LEFT = /without/;
  it('a card payment that has a return since: kept, with its return', async () => {
    await change(payCard(), 'Added payment');
    const button = s.canUndo;
    await change(giveBack(5_000));
    await refused(() => s.undo(button), LEFT);
    expect(s.data.transactions).toHaveLength(4);
  });

  it('a deleted return whose payment has gone since: it does not come back alone', async () => {
    await change(payCard());
    await change(giveBack(5_000));
    const back = s.data.transactions.find((t) => t.returnOf && t.accountId === checking)!.id;
    await change((c) => deleteTransaction(c, back), 'Deleted return');
    const button = s.canUndo;
    await change((c) => deleteTransaction(c, leg().id));
    await refused(() => s.undo(button), LEFT);
    expect(s.data.transactions).toEqual([]);
  });

  it('a payment made larger, then returned for more than it was: the edit stays', async () => {
    await change(payCard(10_000));
    await change((c) => updateTransaction(c, leg().id, { kind: 'transfer', accountId: checking, toAccountId: card, amountCents: 30_000, date: '2026-11-10', merchant: 'Card payment', categoryId: null }), 'Edited');
    const button = s.canUndo;
    await change(giveBack(25_000));
    await refused(() => s.undo(button), LEFT);
    expect(Math.abs(leg().amountCents)).toBe(30_000);
  });

  it('a person who was given an account or an asset since: kept', async () => {
    for (const give of [
      (id: string) => (c: Ctx) => setAccountOwner(c, checking, id),
      (id: string) => (c: Ctx) => createHolding(c, { name: 'Car', kind: 'vehicle', valueCents: 900_000, date: TODAY, ownerId: id }),
    ]) {
      await change((c) => addPerson(c, 'Ana'), 'Add person');
      const button = s.canUndo;
      const ana = s.data.people[0]!.id;
      await change(give(ana));
      await refused(() => s.undo(button), LEFT);
      expect(s.data.people).toHaveLength(1);
      await change((c) => removePerson(c, ana)); // the way out the app offers: hers becomes Shared
      expect([...s.data.accounts, ...s.data.holdings].some((x) => x.ownerId)).toBe(false);
    }
  });

  it('an asset’s old owner who was removed since is not put back on it', async () => {
    await change((c) => addPerson(c, 'Ana'));
    const ana = s.data.people[0]!.id;
    await change((c) => createHolding(c, { name: 'Car', kind: 'vehicle', valueCents: 900_000, date: TODAY, ownerId: ana }));
    const car = s.data.holdings[0]!.id;
    await change((c) => setHoldingOwner(c, car, null), 'Owner');
    const button = s.canUndo;
    await change((c) => removePerson(c, ana));
    await refused(() => s.undo(button), LEFT);
    expect(s.data.holdings[0]!.ownerId).toBeUndefined();
  });

  it('a skipped date whose scheduled item was deleted since: it does not come back', async () => {
    await change(rent);
    const id = s.data.recurring[0]!.id;
    const occ = { recurringId: id, originalDate: '2026-11-28' };
    await change((c) => setOccurrenceException(c, occ, 'skip'));
    await change((c) => ({ ops: c.data.exceptions.map((e): Op => ({ t: 'del', table: 'exceptions', id: e.id })) }), 'Restored');
    const button = s.canUndo;
    await change((c) => deleteRecurring(c, id));
    await refused(() => s.undo(button), LEFT);
    expect(s.data.exceptions).toEqual([]);
  });

  it('what was already wrong in the data before does not stop an unrelated undo', async () => {
    await s.apply([{ t: 'put', table: 'exceptions', value: { id: 'exc_old', recurringId: 'gone', originalDate: TODAY, action: 'skip', createdAt: NOW, updatedAt: NOW } }], { own: true });
    await change(purchase('Shop'), 'Added Shop');
    expect(await s.undo()).toBe('Added Shop');
  });

  it('a record that was already without its own before it was deleted still comes back', async () => {
    await change((c) => ({ ops: purchase('Old')(c).ops.map((o) => (o.t === 'put' && o.table === 'transactions' ? { ...o, value: { ...o.value, provenance: { source: 'csv', importBatchId: 'gone' } } } : o) as Op) }));
    await change((c) => deleteTransaction(c, s.data.transactions[0]!.id), 'Deleted');
    await s.undo();
    expect(merchants()).toEqual(['Old']);
  });

  it('a payment and its return deleted together come back together, and unrelated records do not matter', async () => {
    await change(payCard());
    await change(giveBack(5_000));
    const was = structuredClone(s.data.transactions);
    await change((c) => ({ ops: c.data.transactions.map((t): Op => ({ t: 'del', table: 'transactions', id: t.id })) }), 'Deleted');
    await s.undo();
    expect([...s.data.transactions].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...was].sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('a deleted purchase from an import that was undone since stays deleted', async () => {
    const batch = { id: 'imp_1', accountId: checking, fileName: 's.csv', fileHash: 'h', createdAt: NOW, updatedAt: NOW };
    await s.apply([{ t: 'put', table: 'importBatches', value: batch as never }], { own: true });
    await change((c) => { const r = purchase('Imported')(c); return r.ops.map((o) => (o.t === 'put' && o.table === 'transactions' ? { ...o, value: { ...o.value, provenance: { source: 'csv', importBatchId: 'imp_1' } } } : o) as Op); });
    const id = s.data.transactions.find((t) => t.merchant === 'Imported')!.id;
    await change((c) => deleteTransaction(c, id), 'Deleted');
    const button = s.canUndo;
    await s.apply([{ t: 'put', table: 'importBatches', value: { ...batch, undoneAt: NOW } as never }], { own: true });
    await refused(() => s.undo(button), LEFT);
  });
});

describe('3. a scheduled item that is gone can’t be skipped, moved or given another amount', () => {
  it('refused with a reason, whichever it is; nothing is stored', async () => {
    await change(rent);
    const id = s.data.recurring[0]!.id;
    const occ = { recurringId: id, originalDate: '2026-11-28' };
    // the item is deleted while its page is still open: both are asked for, one after the other
    const gone = change((c) => deleteRecurring(c, id));
    const late = [
      change((c) => setOccurrenceException(c, occ, 'skip')),
      change((c) => setOccurrenceException(c, occ, 'move', { newDate: '2026-11-29' })),
      change((c) => setOccurrenceException(c, occ, 'override', { amountCents: 100 })),
    ];
    await gone;
    for (const p of late) await expect(p).rejects.toThrow(/no longer exists/);
    expect((await saved()).exceptions).toEqual([]);
  });
  it('one that is there is skipped as before', async () => {
    await change(rent);
    await change((c) => setOccurrenceException(c, { recurringId: s.data.recurring[0]!.id, originalDate: '2026-11-28' }, 'skip'));
    expect((await saved()).exceptions).toHaveLength(1);
  });
});

describe('4. a change asked for before the lock is saved before the key is cleared', () => {
  it('asked for in the same moment as the lock: saved, then locked', async () => {
    const p = change(purchase('Coffee'));
    const locked = s.lockWhenSettled();
    expect(s.isLocked).toBe(false);
    await expect(p).resolves.toBeUndefined();
    await locked;
    expect(s.isLocked).toBe(true);
    expect((await saved()).transactions.map((t) => t.merchant)).toEqual(['Coffee']);
  });

  it('waiting behind a save that is being written: all are saved in order, none after the lock is, then the key is cleared', async () => {
    const h = disk.hold();
    const waiting = [change(purchase('One')), change(purchase('Two')), change(reserve(70_000))];
    await h.at;
    const locked = s.lockWhenSettled();
    await expect(change(purchase('Late'))).rejects.toThrow('Locked');
    h.release();
    await Promise.all(waiting);
    await locked;
    expect(s.isLocked).toBe(true);
    expect(() => s.exportMasterKey()).toThrow('Locked');
    const d = await saved();
    expect(d.transactions.map((t) => t.merchant).sort()).toEqual(['One', 'Two']);
    expect(d.settings.minReserveCents).toBe(70_000);
  });

  it('the one before it fails: the waiting one is still saved, and the lock still happens', async () => {
    const h = disk.hold();
    disk.fail = true;
    const first = change(purchase('One'));
    const second = change(purchase('Two'));
    await h.at;
    const locked = s.lockWhenSettled();
    h.release();
    await expect(first).rejects.toThrow('disk full');
    await second;
    await locked;
    expect((await saved()).transactions.map((t) => t.merchant)).toEqual(['Two']);
  });

  it('data replaced by another window: nothing waiting is written over it', async () => {
    const h = disk.hold();
    const waiting = [change(purchase('One')), change(purchase('Two'))].map((p) => p.then(() => 'saved', (e: Error) => e));
    await h.at;
    const other = await WorkspaceStore.unlock(disk, crypto_, { passphrase: PASS });
    await other.apply(updateSettings(other.ctx(NOW, TODAY), { minReserveCents: 1 }));
    const locked = s.lockWhenSettled();
    h.release();
    for (const r of await Promise.all(waiting)) expect(r).toBeInstanceOf(StaleDataError);
    await locked;
    expect((await saved()).transactions).toEqual([]);
    expect((await saved()).settings.minReserveCents).toBe(1);
  });
});
