import { beforeEach, describe, expect, it } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import {
  addPerson, addTransaction, dailySnapshotOps, MemoryAdapter, onboard, removePerson, renamePerson, StaleDataError, UndoError, updateSettings, WorkspaceStore, type Op,
} from '../src';

/**
 * Phase 12B: overlapping changes. Each test makes the overlap on purpose, by holding storage at a chosen step (`gate`),
 * never by waiting, and checks the saved copy (unlocked again from storage) as well as the one on screen.
 */
const crypto_ = createWebCryptoProvider(globalThis.crypto);
const PASS = 'correct horse battery';
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';

class GatedAdapter extends MemoryAdapter {
  private gates = new Map<string, { reached: () => void; open: Promise<void> }>();
  /** The next `step` stops until `release`; `reached` resolves once it is there. */
  hold(step: 'write' | 'read') {
    let release!: () => void;
    let reached!: () => void;
    const at = new Promise<void>((r) => { reached = r; });
    this.gates.set(step, { reached, open: new Promise<void>((r) => { release = r; }) });
    return { at, release };
  }
  private async pass(step: string) {
    const g = this.gates.get(step);
    if (!g) return;
    this.gates.delete(step);
    g.reached();
    await g.open;
  }
  override async writeRowsIfRevision(...a: Parameters<MemoryAdapter['writeRowsIfRevision']>) { await this.pass('write'); return super.writeRowsIfRevision(...a); }
  override async loadRows() { await this.pass('read'); return super.loadRows(); }
}

let disk: GatedAdapter;
let a: WorkspaceStore;
beforeEach(async () => {
  disk = new GatedAdapter();
  a = (await WorkspaceStore.create(disk, crypto_, PASS, { withRecoveryKey: false, now: NOW })).store;
  await a.apply(onboard(a.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
});
const open = () => WorkspaceStore.unlock(disk, crypto_, { passphrase: PASS });
/** A change as both apps make it (`useRun`): worked out when its turn comes. */
const change = (s: WorkspaceStore, fn: (c: ReturnType<WorkspaceStore['ctx']>) => Op[] | { ops: Op[] }, undoLabel?: string) =>
  s.apply(() => { const r = fn(s.ctx(NOW, TODAY)); return Array.isArray(r) ? r : r.ops; }, undoLabel ? { undoLabel } : {});
const reserve = (cents: number) => (c: ReturnType<WorkspaceStore['ctx']>) => updateSettings(c, { minReserveCents: cents });
const dark = (c: ReturnType<WorkspaceStore['ctx']>) => updateSettings(c, { theme: 'dark' });
const purchase = (merchant: string) => (c: ReturnType<WorkspaceStore['ctx']>) =>
  addTransaction(c, { kind: 'expense', accountId: c.data.accounts[0]!.id, amountCents: 650, date: TODAY, merchant } as never) as unknown as { ops: Op[] };
const settings = async () => (await open()).data.settings;
const outcome = (p: Promise<unknown>) => p.then(() => 'saved', (e: Error) => e.name);

describe('two changes in one window', () => {
  it('the reserve, then the appearance while the reserve is still being written: both are kept', async () => {
    const g = disk.hold('write');
    const first = change(a, reserve(50_000));
    await g.at;
    const second = change(a, dark);
    g.release();
    await Promise.all([first, second]);
    expect(a.data.settings).toMatchObject({ minReserveCents: 50_000, theme: 'dark' });
    expect(await settings()).toMatchObject({ minReserveCents: 50_000, theme: 'dark' });
  });

  it('ready-made ops from before the other change are refused, and leave it alone', async () => {
    const g = disk.hold('write');
    const old = updateSettings(a.ctx(NOW, TODAY), { theme: 'dark' });
    const first = change(a, reserve(50_000));
    await g.at;
    const second = outcome(a.apply(old));
    g.release();
    await first;
    expect(await second).toBe('StaleDataError');
    expect(await settings()).toMatchObject({ minReserveCents: 50_000, theme: 'system' });
  });

  it('a change that is no longer valid at its turn is refused by its own rule: the removed person is not brought back', async () => {
    await change(a, (c) => addPerson(c, 'Ana'));
    const id = a.data.people[0]!.id;
    const g = disk.hold('write');
    const first = change(a, (c) => removePerson(c, id));
    await g.at;
    const second = outcome(change(a, (c) => renamePerson(c, id, 'Ana María')));
    g.release();
    await first;
    expect(await second).toBe('CommandError');
    expect((await open()).data.people).toEqual([]);
  });

  it('the daily record made while a change is being written keeps that change', async () => {
    const g = disk.hold('write');
    const first = change(a, reserve(50_000));
    await g.at;
    const second = a.apply(() => dailySnapshotOps(a.ctx(NOW, TODAY)));
    g.release();
    await Promise.all([first, second]);
    expect((await settings()).minReserveCents).toBe(50_000);
  });
});

describe('another window saved first', () => {
  it('a change made while the other window’s data is being read in is refused, and nothing newer is overwritten', async () => {
    const b = await open();
    await change(b, reserve(70_000));
    const g = disk.hold('read');
    const refresh = a.refreshIfChanged(() => true);
    await g.at;
    const mine = outcome(change(a, dark)); // decided while the old reserve was still on screen
    g.release();
    await refresh;
    expect(await mine).toBe('StaleDataError');
    expect(a.data.settings).toMatchObject({ minReserveCents: 70_000, theme: 'system' });
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'system' });
    await change(a, dark); // asked for again on the data now shown: both are kept
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'dark' });
  });

  it('two quick changes after it: both are refused, not only the first', async () => {
    const b = await open();
    await change(b, reserve(70_000));
    const both = await Promise.all([outcome(change(a, dark)), outcome(change(a, (c) => updateSettings(c, { minReserveCents: 10_000 })))]);
    expect(both).toEqual(['StaleDataError', 'StaleDataError']);
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'system' });
  });

  it('both windows save at the same moment: one is saved, the other refused, and the saved one stays', async () => {
    const b = await open();
    const g = disk.hold('write');
    const mine = outcome(change(a, dark));
    await g.at; // worked out and encrypted, about to be written
    await change(b, reserve(70_000));
    g.release();
    expect(await mine).toBe('StaleDataError');
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'system' });
  });

  it('Undo pressed while the other window’s data is being read in: refused with a reason, nothing reverted', async () => {
    await change(a, dark, 'Appearance');
    const entry = a.canUndo;
    const b = await open();
    await change(b, reserve(70_000));
    const g = disk.hold('read');
    const refresh = a.refreshIfChanged(() => true);
    await g.at;
    const undo = a.undo(entry).then(() => 'saved', (e: Error) => e);
    g.release();
    await refresh;
    const e = await undo;
    expect(e).toBeInstanceOf(UndoError);
    expect((e as Error).message).toMatch(/newer data.*Nothing was changed/);
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'dark' });
  });

  it('Undo when the other window has saved and this one has not noticed: refused, nothing reverted', async () => {
    await change(a, dark, 'Appearance');
    const b = await open();
    await change(b, reserve(70_000));
    await expect(a.undo()).rejects.toBeInstanceOf(StaleDataError);
    expect(await settings()).toMatchObject({ minReserveCents: 70_000, theme: 'dark' });
  });
});

describe('Undo puts back only what its change did', () => {
  it('a purchase, then the reserve and a finished backup: undoing the purchase keeps both', async () => {
    await change(a, purchase('Shop'), 'Added Shop');
    const shop = a.canUndo; // its own Undo button (Phase 54: Ctrl+Z stops at the newer reserve)
    const before = a.data.settings.txSinceBackup;
    await change(a, reserve(50_000));
    await a.confirmBackup({ madeAt: NOW + 1, changes: 1 }, NOW + 2);
    await a.undo(shop);
    expect(a.data.transactions.some((t) => t.merchant === 'Shop')).toBe(false);
    expect(await settings()).toMatchObject({ minReserveCents: 50_000, lastBackupAt: NOW + 1, txSinceBackup: Math.max(0, before - 1 - 1) });
  });

  it('undone while a later change is being written: that change stays', async () => {
    await change(a, purchase('Shop'), 'Added Shop');
    const shop = a.canUndo;
    const g = disk.hold('write');
    const later = change(a, reserve(50_000));
    await g.at;
    const undo = a.undo(shop);
    g.release();
    await Promise.all([later, undo]);
    expect((await open()).data.transactions.some((t) => t.merchant === 'Shop')).toBe(false);
    expect((await settings()).minReserveCents).toBe(50_000);
  });

  it('with nothing changed since, everything returns exactly', async () => {
    const was = structuredClone(a.data);
    await change(a, purchase('Shop'), 'Added Shop');
    await a.undo();
    expect(a.data).toEqual(was);
  });

  it('the same detail changed again since: refused, and the newer value stays', async () => {
    await change(a, reserve(50_000), 'Reserve');
    await change(a, reserve(80_000));
    await expect(a.undo(a.canUndo)).rejects.toThrow(/same details were changed again/);
    expect((await settings()).minReserveCents).toBe(80_000);
    expect(a.canUndo?.label).toBe('Reserve');
  });

  it('an older Undo button never undoes a newer change', async () => {
    await change(a, (c) => addPerson(c, 'Ana'), 'Ana');
    const ana = a.canUndo;
    await change(a, (c) => addPerson(c, 'Luis'), 'Luis');
    const luis = a.canUndo;
    await expect(a.undo(ana)).rejects.toThrow(/Undo that first/);
    expect(a.data.people.map((p) => p.name)).toEqual(['Ana', 'Luis']);
    await a.undo(luis);
    await a.undo(ana);
    expect(a.data.people).toEqual([]);
    await expect(a.undo(ana)).rejects.toBeInstanceOf(UndoError); // pressed twice: once only
  });

  it('a button shown when its change was already out of reach undoes nothing, never the next change', async () => {
    const button = a.canUndo; // null: newer data was loaded just before the message appeared
    expect(button).toBeNull();
    await change(a, reserve(50_000), 'Reserve');
    await expect(a.undo(button)).rejects.toBeInstanceOf(UndoError);
    expect((await settings()).minReserveCents).toBe(50_000);
  });

  it('a failed write keeps the entry, so Undo can be pressed again', async () => {
    await change(a, reserve(50_000), 'Reserve');
    const real = disk.writeRowsIfRevision;
    disk.writeRowsIfRevision = async () => { throw new Error('disk full'); };
    await expect(a.undo()).rejects.toThrow('disk full');
    disk.writeRowsIfRevision = real;
    expect(a.data.settings.minReserveCents).toBe(50_000);
    await a.undo();
    expect((await settings()).minReserveCents).toBe(0);
  });
});

it('says a change is being saved until it is saved or refused', async () => {
  expect(a.isSaving).toBe(false);
  const g = disk.hold('write');
  const p = change(a, dark);
  expect(a.isSaving).toBe(true);
  await g.at;
  g.release();
  await p;
  expect(a.isSaving).toBe(false);
  await expect(a.apply(() => { throw new Error('no'); })).rejects.toThrow('no');
  expect(a.isSaving).toBe(false);
});
