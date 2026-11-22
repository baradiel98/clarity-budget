import { describe, expect, it, vi } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { WrongSecretError, type VaultMeta } from '@clarity/security';
import { canonicalJSON, MemoryAdapter, WorkspaceChangedError, WorkspaceStore, onboard, updateSettings, type WorkspaceIdentity } from '../src';

/**
 * Phase 9I: two tabs = two WorkspaceStore instances over ONE shared storage (as two browser tabs share one IndexedDB).
 * Reproduces the Phase 9H defects and checks the fixes: every key-slot write is compare-and-write against the exact
 * stored vault record and workspace generation; every record save checks the same identity in its own transaction; a
 * restore makes a new generation; a delete leaves nothing an old tab can write into. Real WebCrypto provider.
 */
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';
const OLD = 'correct horse battery';
const NEW = 'a brand new passphrase';
const OTHER = 'yet another passphrase';

async function twoTabs(opts: { bRecovery?: boolean } = {}) {
  const disk = new MemoryAdapter();
  const { store: a, recoveryKey } = await WorkspaceStore.create(disk, web, OLD, { withRecoveryKey: true, now: NOW });
  await a.apply(onboard(a.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
  const b = await WorkspaceStore.unlock(disk, web, opts.bRecovery ? { recoveryKey: recoveryKey! } : { passphrase: OLD });
  return { disk, a, b, recoveryKey: recoveryKey! };
}
const opens = async (disk: MemoryAdapter, how: { passphrase: string } | { recoveryKey: string }) => {
  try {
    await WorkspaceStore.unlock(disk, web, how);
    return true;
  } catch {
    return false;
  }
};
const snapshot = async (disk: MemoryAdapter) => canonicalJSON({ meta: await disk.loadVaultMeta(), gen: await disk.loadGeneration(), rev: await disk.loadRevision(), rows: (await disk.loadRows()).sort((x, y) => `${x.table}/${x.id}`.localeCompare(`${y.table}/${y.id}`)) });
const stale = (change: string) => expect.objectContaining({ name: 'WorkspaceChangedError', change });
const save = (s: WorkspaceStore, cents: number) => s.apply(updateSettings(s.ctx(NOW, TODAY), { minReserveCents: cents }));
async function backupOf(passphrase: string, cents: number) {
  const other = new MemoryAdapter();
  const { store } = await WorkspaceStore.create(other, web, passphrase, { withRecoveryKey: false, now: NOW });
  await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: cents }));
  return store.exportBackup('web');
}
/** Every key-slot write a stale store can attempt (recovery-key reset is checked separately: it needs a recovery unlock). */
const KEY_OPS: [string, (s: WorkspaceStore) => Promise<unknown>][] = [
  ['changePassphrase', (s) => s.changePassphrase(OLD, OTHER)],
  ['regenerateRecoveryKey', (s) => s.regenerateRecoveryKey()],
  ['removeRecoveryKey', (s) => s.removeRecoveryKey()],
];

describe('key slots: a stale tab can never write old slots back (9H defects 1–2)', () => {
  it('A changes the passphrase: each key operation in a stale tab B is refused, writes nothing, and B locks; only the new passphrase works', async () => {
    for (const [name, op] of KEY_OPS) {
      const { disk, a, b } = await twoTabs();
      await a.changePassphrase(OLD, NEW);
      const before = await snapshot(disk);
      await expect(op(b), name).rejects.toEqual(stale('changed'));
      expect(await snapshot(disk), name).toBe(before); // nothing written
      await b.lockWhenSettled();
      expect(b.isLocked, name).toBe(true);
      expect(b.invalidatedBy).toBe('changed');
      expect(await opens(disk, { passphrase: NEW }), name).toBe(true);
      expect(await opens(disk, { passphrase: OLD }), name).toBe(false);
      expect(await opens(disk, { passphrase: OTHER }), name).toBe(false);
    }
  });

  it('A removes the recovery key: no stale key operation in B brings it back', async () => {
    for (const [name, op] of KEY_OPS) {
      const { disk, a, b, recoveryKey } = await twoTabs();
      await a.removeRecoveryKey();
      await expect(op(b), name).rejects.toEqual(stale('changed'));
      expect(await opens(disk, { recoveryKey }), name).toBe(false);
      expect(await opens(disk, { passphrase: OLD }), name).toBe(true);
    }
  });

  it('A rotates the recovery key: the old one stays dead whatever stale B does; the new one works', async () => {
    for (const [name, op] of KEY_OPS) {
      const { disk, a, b, recoveryKey } = await twoTabs();
      const fresh = await a.regenerateRecoveryKey();
      await expect(op(b), name).rejects.toEqual(stale('changed'));
      expect(await opens(disk, { recoveryKey }), name).toBe(false);
      expect(await opens(disk, { recoveryKey: fresh }), name).toBe(true);
    }
  });

  it('recovery-key reset in another tab (8B: based on the slots as stored now) cannot use a revoked recovery key', async () => {
    const { disk, a, b, recoveryKey } = await twoTabs({ bRecovery: true });
    const fresh = await a.regenerateRecoveryKey();
    const before = await snapshot(disk);
    await expect(b.resetPassphraseWithRecoveryKey(recoveryKey, NEW)).rejects.toBeInstanceOf(WrongSecretError);
    expect(await snapshot(disk)).toBe(before);
    expect(await opens(disk, { recoveryKey: fresh })).toBe(true);
    expect(await opens(disk, { passphrase: OLD })).toBe(true);
  });

  it('two tabs change key slots at the same moment: exactly one succeeds, the other writes nothing', async () => {
    const { disk, a, b } = await twoTabs();
    const results = await Promise.allSettled([a.changePassphrase(OLD, NEW), b.changePassphrase(OLD, OTHER)]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const refused = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0]!.reason).toBeInstanceOf(WorkspaceChangedError);
    const newWorks = await opens(disk, { passphrase: NEW });
    const otherWorks = await opens(disk, { passphrase: OTHER });
    expect(newWorks !== otherWorks).toBe(true); // one winner, never a mix
    expect(await opens(disk, { passphrase: OLD })).toBe(false);
  });

  it('the compare is on the exact stored record, independent of key order; a fresh tab after the change works normally', async () => {
    const { disk, a } = await twoTabs();
    await a.changePassphrase(OLD, NEW);
    const c = await WorkspaceStore.unlock(disk, web, { passphrase: NEW });
    // the same record with its keys in another order is still "the same"
    const m = (await disk.loadVaultMeta())!;
    disk.meta = Object.fromEntries(Object.entries(m).reverse()) as unknown as VaultMeta;
    const k = await c.regenerateRecoveryKey();
    expect(await opens(disk, { recoveryKey: k })).toBe(true);
    expect(await opens(disk, { passphrase: NEW })).toBe(true);
  });
});

describe('workspace lifecycle: restore and delete (9H defects 3–5)', () => {
  it('A restores a backup: B cannot save or write key slots, and locks; the restored workspace still opens with its own passphrase', async () => {
    const { disk, b } = await twoTabs();
    const file = await backupOf(OTHER, 77_700);
    const restored = await WorkspaceStore.restoreBackup(disk, web, file, { passphrase: OTHER });
    const before = await snapshot(disk);
    await expect(save(b, 9)).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    await expect(b.changePassphrase(OLD, NEW)).rejects.toThrow('Locked'); // B is locking: refused at once
    expect(await snapshot(disk)).toBe(before);
    await b.lockWhenSettled();
    expect(b.isLocked).toBe(true);
    expect(b.data.accounts).toEqual([]); // the old workspace's data is gone from memory
    const again = await WorkspaceStore.unlock(disk, web, { passphrase: OTHER });
    expect(again.data.accounts.some((x) => x.openingBalanceCents === 77_700)).toBe(true);
    void restored;
  });

  it('a stale key operation straight after a restore (no save first) is refused too, and nothing is written', async () => {
    const { disk, b } = await twoTabs();
    await WorkspaceStore.restoreBackup(disk, web, await backupOf(OTHER, 1), { passphrase: OTHER });
    const before = await snapshot(disk);
    for (const [name, op] of KEY_OPS) {
      const fresh = await WorkspaceStore.unlock(disk, web, { passphrase: OTHER }); // control: a current tab is fine
      void fresh;
      if (b.isClosing || b.isLocked) break;
      await expect(op(b), name).rejects.toEqual(stale('replaced'));
    }
    expect(await snapshot(disk)).toBe(before);
    expect(await opens(disk, { passphrase: OTHER })).toBe(true);
  });

  it('restoring the SAME workspace (same vault id) still makes a new generation: an older tab is refused', async () => {
    const { disk, a, b } = await twoTabs();
    const file = await a.exportBackup('web');
    await WorkspaceStore.restoreBackup(disk, web, file, { passphrase: OLD });
    await expect(save(b, 5)).rejects.toEqual(stale('replaced'));
  });

  it('A deletes the workspace: B cannot save, write key slots, recreate it or leave encrypted records behind', async () => {
    const { disk, a, b } = await twoTabs();
    await a.wipe();
    for (let i = 0; i < 2; i++) await expect(save(b, i)).rejects.toThrow(/changed in another tab|Locked/);
    await expect(b.apply(onboard(b.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }))).rejects.toThrow(/Locked/);
    await expect(b.regenerateRecoveryKey()).rejects.toThrow(/Locked/);
    expect(await disk.loadVaultMeta()).toBeNull();
    expect(await disk.loadRows()).toEqual([]);
    expect(await disk.loadGeneration()).toBeNull();
    expect(b.isLocked || b.isClosing).toBe(true);
    expect(b.invalidatedBy).toBe('deleted');
  });

  it('a key operation as the FIRST thing a stale tab does after a delete is refused (no vault comes back)', async () => {
    for (const [name, op] of KEY_OPS) {
      const { disk, a, b } = await twoTabs();
      await a.wipe();
      await expect(op(b), name).rejects.toEqual(stale('deleted'));
      expect(await WorkspaceStore.exists(disk), name).toBe(false);
      expect(await opens(disk, { passphrase: OLD }), name).toBe(false);
    }
  });

  it('after a delete, a new workspace is created and opens; the old tab cannot damage it', async () => {
    const { disk, a, b } = await twoTabs();
    await a.wipe();
    const { store: c } = await WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW });
    await c.apply(onboard(c.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const before = await snapshot(disk);
    await expect(save(b, 1)).rejects.toEqual(stale('replaced'));
    await expect(b.apply(onboard(b.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }))).rejects.toThrow(/Locked/);
    await expect(b.wipe()).rejects.toThrow(/Locked|changed in another tab/); // a stale tab can't delete the new workspace either
    expect(await snapshot(disk)).toBe(before);
    const again = await WorkspaceStore.unlock(disk, web, { passphrase: NEW });
    expect(again.data.accounts.map((x) => x.openingBalanceCents)).toEqual([31_400]);
  });

  it('a stale tab that has not noticed yet cannot delete a workspace created or restored elsewhere', async () => {
    const { disk, a, b } = await twoTabs();
    await a.wipe();
    await WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW });
    const before = await snapshot(disk);
    await expect(b.wipe()).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    expect(await opens(disk, { passphrase: NEW })).toBe(true);
  });

  it('a reload after a delete or restore elsewhere locks instead of loading an empty or foreign workspace', async () => {
    {
      const { a, b } = await twoTabs();
      await a.wipe();
      await expect(b.reload()).rejects.toEqual(stale('deleted'));
      await b.lockWhenSettled();
      expect(b.isLocked).toBe(true);
    }
    const { disk, b } = await twoTabs();
    await WorkspaceStore.restoreBackup(disk, web, await backupOf(OTHER, 5), { passphrase: OTHER });
    await expect(b.reload()).rejects.toEqual(stale('replaced'));
    await b.lockWhenSettled();
    expect(b.isLocked).toBe(true);
    expect(b.data.accounts).toEqual([]);
  });

  it('normal two-tab behaviour is unchanged: B saves after A saved (reload, then save), and both see one workspace', async () => {
    const { disk, a, b } = await twoTabs();
    await save(a, 100);
    await expect(save(b, 200)).rejects.toThrow('changed in another tab'); // the existing StaleDataError, not a lock
    expect(b.isLocked).toBe(false);
    expect(b.data.settings.minReserveCents).toBe(100); // reloaded
    await save(b, 200);
    expect((await WorkspaceStore.unlock(disk, web, { passphrase: OLD })).data.settings.minReserveCents).toBe(200);
  });

  it('a workspace made before Phase 9I (no generation) gets one at unlock and is then protected the same way', async () => {
    const { disk } = await twoTabs();
    disk.generation = null; // as stored by an older version
    const a = await WorkspaceStore.unlock(disk, web, { passphrase: OLD });
    const gen = await disk.loadGeneration();
    expect(gen).toMatch(/^[0-9a-f]{32}$/);
    const b = await WorkspaceStore.unlock(disk, web, { passphrase: OLD });
    expect(await disk.loadGeneration()).toBe(gen); // the second unlock reuses it
    await a.changePassphrase(OLD, NEW);
    await expect(b.regenerateRecoveryKey()).rejects.toEqual(stale('changed'));
    expect(await opens(disk, { passphrase: NEW })).toBe(true);
  });

  it('a missing generation is never invented for a store that is already open (no implicit initialisation)', async () => {
    const { disk, b } = await twoTabs();
    disk.generation = null; // e.g. the database was recreated empty and only a vault record came back
    await expect(save(b, 1)).rejects.toEqual(stale('replaced'));
    expect(await disk.loadGeneration()).toBeNull();
  });
});

/** A promise and its resolver (the project's TS lib predates Promise.withResolvers). */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('save-safe invalidation', () => {
  /** Storage whose next guarded row write can be held open. */
  class Held extends MemoryAdapter {
    hold: Promise<void> | null = null;
    started = deferred();
    override async writeRowsIfRevision(...a: Parameters<MemoryAdapter['writeRowsIfRevision']>) {
      if (this.hold) { this.started.resolve(); await this.hold; }
      return super.writeRowsIfRevision(...a);
    }
  }
  async function heldTabs() {
    const disk = new Held();
    const { store: a } = await WorkspaceStore.create(disk, web, OLD, { withRecoveryKey: true, now: NOW });
    const b = await WorkspaceStore.unlock(disk, web, { passphrase: OLD });
    return { disk, a, b };
  }

  it('B has a save running when it finds out: that save settles (refused, nothing written), then the key is cleared; one lock', async () => {
    const { disk, a, b } = await heldTabs();
    const gate = deferred();
    disk.hold = gate.promise;
    const spy = vi.spyOn(b, 'lock');
    const saving = save(b, 42);
    saving.catch(() => undefined);
    await disk.started.promise; // B's save is in its write
    disk.hold = null;
    await a.changePassphrase(OLD, NEW); // meanwhile A changes the key slots
    const before = await snapshot(disk);
    const revalidating = b.revalidate(); // e.g. a message or the tab becoming visible: queued behind the save
    expect(b.isLocked).toBe(false); // the key is still in use by the running save
    gate.resolve();
    await expect(saving).rejects.toEqual(stale('changed'));
    expect(await revalidating).toBe('changed');
    await b.lockWhenSettled();
    expect(b.isLocked).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await snapshot(disk)).toBe(before);
    expect(await opens(disk as MemoryAdapter, { passphrase: NEW })).toBe(true);
  });

  it('once invalidated, new operations are refused at once; repeated triggers lock once; revalidate never rejects or waits on itself', async () => {
    const { disk, a, b } = await heldTabs();
    await a.wipe();
    const spy = vi.spyOn(b, 'lock');
    const results = await Promise.all([b.revalidate(), b.revalidate(), b.revalidate()]);
    expect(results[0]).toBe('deleted');
    await expect(save(b, 1)).rejects.toThrow('Locked');
    await expect(b.changePassphrase(OLD, NEW)).rejects.toThrow('Locked');
    await b.lockWhenSettled();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await disk.loadRows()).toEqual([]);
  });

  it('events: the session hears one "invalidated" per store, and key-slot changes name the slots they replaced', async () => {
    const { disk, a, b } = await heldTabs();
    const seenA: unknown[] = [];
    const seenB: unknown[] = [];
    a.onWorkspaceEvent((e) => seenA.push(e));
    b.onWorkspaceEvent((e) => seenB.push(e));
    const refBefore = a.workspaceRef;
    expect(b.workspaceRef).toEqual(refBefore); // both tabs hold the same workspace and slots
    await a.changePassphrase(OLD, NEW);
    expect(seenA).toEqual([{ type: 'key-slots-changed', before: refBefore }]);
    expect(a.workspaceRef.slots).not.toBe(refBefore.slots);
    await b.revalidate();
    await b.revalidate();
    await expect(save(b, 1)).rejects.toThrow();
    expect(seenB).toEqual([{ type: 'invalidated', change: 'changed' }]);
    void disk;
  });

  it('a failed guarded write leaves no partial state (memory and storage unchanged)', async () => {
    const { disk, a, b } = await heldTabs();
    await a.removeRecoveryKey();
    const before = await snapshot(disk);
    const dataBefore = JSON.stringify(b.data.settings);
    await expect(save(b, 99)).rejects.toEqual(stale('changed'));
    expect(await snapshot(disk)).toBe(before);
    expect(JSON.stringify(b.data.settings) === dataBefore || b.isLocked).toBe(true);
  });
});

describe('identity check helpers', () => {
  it('saveVaultMetaIf / writeRowsIfRevision on MemoryAdapter refuse a wrong generation or record and write nothing', async () => {
    const disk = new MemoryAdapter();
    const { store } = await WorkspaceStore.create(disk, web, OLD, { withRecoveryKey: false, now: NOW });
    const meta = (await disk.loadVaultMeta())!;
    const gen = (await disk.loadGeneration())!;
    const wrongGen: WorkspaceIdentity = { meta, generation: 'x' };
    const wrongMeta: WorkspaceIdentity = { meta: { ...meta, vaultId: 'other' }, generation: gen };
    const before = await snapshot(disk);
    await expect(disk.saveVaultMetaIf(wrongGen, meta)).rejects.toEqual(stale('replaced'));
    await expect(disk.writeRowsIfRevision([], null, 'r', wrongMeta)).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    await expect(disk.createWorkspace(meta, 'y')).rejects.toThrow('A workspace already exists');
    void store;
  });
});
