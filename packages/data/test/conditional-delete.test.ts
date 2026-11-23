import { describe, expect, it } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { canonicalJSON, MemoryAdapter, WorkspaceChangedError, WorkspaceStore, onboard, storedWipeExpectation, updateSettings, type WipeExpectation } from '../src';

/**
 * Phase 9K (Phase 9J findings R1/R2): deleting a workspace is ONE conditional storage operation (`wipeIf`): it removes
 * the workspace only if storage still holds the vault id and generation the deleting store (or lock screen) loaded.
 * Several stores share one storage, as tabs share one IndexedDB. A held delete stands for a delete request that has
 * started (and is waiting, e.g. for a running save, Phase 9F) while another tab commits a restore or a new workspace.
 */
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';
const OLD = 'correct horse battery';
const NEW = 'a brand new passphrase';
const OTHER = 'yet another passphrase';

/** Shared storage whose next delete can be held before it runs (its check and deletion are one step, after the hold). */
class Held extends MemoryAdapter {
  hold: Promise<void> | null = null;
  reached: (() => void) | null = null;
  holdNextWipe() {
    let open!: () => void;
    this.hold = new Promise((r) => { open = r; });
    const reached = new Promise<void>((r) => { this.reached = r; });
    return { reached, open };
  }
  override async wipeIf(expected: WipeExpectation) {
    if (this.hold) { const h = this.hold; this.hold = null; this.reached?.(); await h; } // only the next delete is held
    return super.wipeIf(expected);
  }
}
const snapshot = async (d: MemoryAdapter) => canonicalJSON({ meta: await d.loadVaultMeta(), gen: await d.loadGeneration(), rev: await d.loadRevision(), rows: (await d.loadRows()).sort((x, y) => `${x.table}/${x.id}`.localeCompare(`${y.table}/${y.id}`)) });
const opens = (d: MemoryAdapter, how: { passphrase: string }) => WorkspaceStore.unlock(d, web, how).then(() => true, () => false);
const stale = (change: string) => expect.objectContaining({ name: 'WorkspaceChangedError', change });

async function tabs(n = 3) {
  const disk = new Held();
  const { store: first } = await WorkspaceStore.create(disk, web, OLD, { withRecoveryKey: false, now: NOW });
  await first.apply(onboard(first.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
  const others: WorkspaceStore[] = [];
  for (let i = 1; i < n; i++) others.push(await WorkspaceStore.unlock(disk, web, { passphrase: OLD }));
  return { disk, a: first, b: others[0]!, c: others[1]! };
}
async function backupOf(passphrase: string, cents: number) {
  const d = new MemoryAdapter();
  const { store } = await WorkspaceStore.create(d, web, passphrase, { withRecoveryKey: false, now: NOW });
  await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: cents }));
  return store.exportBackup('web');
}
const balances = async (d: MemoryAdapter, passphrase: string) => (await WorkspaceStore.unlock(d, web, { passphrase })).data.accounts.map((x) => x.openingBalanceCents);

describe('conditional delete: the 9J races', () => {
  it('R1: a restore commits after an old delete started: the old delete is refused, writes nothing, and the restored workspace opens', async () => {
    const { disk, a } = await tabs();
    const file = await backupOf(OTHER, 77_700);
    const held = disk.holdNextWipe();
    const deleting = a.wipe();
    deleting.catch(() => undefined);
    await held.reached;
    await WorkspaceStore.restoreBackup(disk, web, file, { passphrase: OTHER }); // tab B restores
    const before = await snapshot(disk);
    held.open();
    await expect(deleting).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    expect(await balances(disk, OTHER)).toEqual([77_700]);
    expect(a.isLocked).toBe(true); // the stale tab invalidated itself (save-safe lock)
  });

  it('R1 with the same backup (same vault id): still refused, because the restore made a new generation', async () => {
    const { disk, a, b } = await tabs();
    const file = await b.exportBackup('web');
    const held = disk.holdNextWipe();
    const deleting = a.wipe();
    deleting.catch(() => undefined);
    await held.reached;
    await WorkspaceStore.restoreBackup(disk, web, file, { passphrase: OLD });
    held.open();
    await expect(deleting).rejects.toEqual(stale('replaced'));
    expect(await opens(disk, { passphrase: OLD })).toBe(true);
  });

  it('R2: another tab deletes and creates a new workspace before the old delete continues: the new workspace survives', async () => {
    const { disk, a, c } = await tabs();
    const held = disk.holdNextWipe();
    const deleting = a.wipe();
    deleting.catch(() => undefined);
    await held.reached;
    await c.wipe(); // tab C deletes (its delete is not held)
    const { store: n } = await WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW });
    await n.apply(onboard(n.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const before = await snapshot(disk);
    held.open();
    await expect(deleting).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    expect(await balances(disk, NEW)).toEqual([31_400]);
  });

  it('a restore or create AFTER a successful delete survives (nothing deletes later)', async () => {
    const { disk, a } = await tabs();
    await a.wipe();
    expect(await WorkspaceStore.exists(disk)).toBe(false);
    await WorkspaceStore.restoreBackup(disk, web, await backupOf(OTHER, 1_000), { passphrase: OTHER });
    expect(await balances(disk, OTHER)).toEqual([1_000]);
    const fresh = new Held();
    const { store: f } = await WorkspaceStore.create(fresh, web, OLD, { withRecoveryKey: false, now: NOW });
    await f.wipe();
    await WorkspaceStore.create(fresh, web, NEW, { withRecoveryKey: false, now: NOW });
    expect(await opens(fresh, { passphrase: NEW })).toBe(true);
  });

  it('two simultaneous deletes: one deletes; the other is refused and is not destructive, even if a new workspace appears in between', async () => {
    const { disk, a, b } = await tabs();
    const held = disk.holdNextWipe();
    const second = b.wipe(); // held
    second.catch(() => undefined);
    await held.reached;
    await a.wipe(); // the first one goes through
    await WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW });
    const before = await snapshot(disk);
    held.open();
    await expect(second).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    expect(await opens(disk, { passphrase: NEW })).toBe(true);
  });

  it('a stale delete when nothing replaced the workspace yet (already deleted): refused as "deleted", nothing written', async () => {
    const { disk, a, b } = await tabs();
    await a.wipe();
    const before = await snapshot(disk);
    await expect(b.wipe()).rejects.toEqual(stale('deleted'));
    expect(await snapshot(disk)).toBe(before);
    expect(await WorkspaceStore.exists(disk)).toBe(false);
  });

  it('repeated delete requests in one tab share one operation', async () => {
    const { disk, a } = await tabs();
    const held = disk.holdNextWipe();
    const one = a.wipe();
    const two = a.wipe();
    expect(two).toBe(one);
    await held.reached;
    held.open();
    await Promise.all([one, two]);
    expect(await WorkspaceStore.exists(disk)).toBe(false);
  });
});

describe('conditional delete: identity and failure', () => {
  it('a delete removes every trace: vault record, generation, revision and records', async () => {
    const { disk, a } = await tabs(1);
    await a.wipe();
    expect(await disk.loadVaultMeta()).toBeNull();
    expect(await disk.loadGeneration()).toBeNull();
    expect(await disk.loadRevision()).toBeNull();
    expect(await disk.loadRows()).toEqual([]);
  });

  it('a delete that fails leaves the original workspace completely intact and usable', async () => {
    class Failing extends MemoryAdapter {
      override async wipeIf(): Promise<void> { throw new Error('disk error'); }
    }
    const disk = new Failing();
    const { store } = await WorkspaceStore.create(disk, web, OLD, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 5_000 }));
    const before = await snapshot(disk);
    await expect(store.wipe()).rejects.toThrow('disk error');
    expect(await snapshot(disk)).toBe(before);
    expect(store.isLocked).toBe(false); // not invalidated: the session stays open
    await store.apply(updateSettings(store.ctx(NOW, TODAY), { minReserveCents: 10 })); // and can still save
    expect((await WorkspaceStore.unlock(disk, web, { passphrase: OLD })).data.settings.minReserveCents).toBe(10);
  });

  it('wipeIf directly: a wrong vault id or generation is refused without changing anything', async () => {
    const { disk } = await tabs(1);
    const right = (await storedWipeExpectation(disk))!;
    const before = await snapshot(disk);
    await expect(disk.wipeIf({ ...right, generation: 'not-it' })).rejects.toEqual(stale('replaced'));
    await expect(disk.wipeIf({ ...right, vaultId: 'other' })).rejects.toEqual(stale('replaced'));
    await expect(disk.wipeIf({ ...right, generation: null })).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    await disk.wipeIf(right);
    await expect(disk.wipeIf(right)).rejects.toEqual(stale('deleted'));
  });

  it('a workspace stored before Phase 9I (generation null) can still be deleted, but only for that exact workspace', async () => {
    const { disk } = await tabs(1);
    disk.generation = null; // as stored by an older version, never unlocked since
    const lockScreen = (await storedWipeExpectation(disk))!; // what a lock screen would capture
    expect(lockScreen.generation).toBeNull();
    await expect(disk.wipeIf({ ...lockScreen, vaultId: 'other' })).rejects.toBeInstanceOf(WorkspaceChangedError);
    await disk.wipeIf(lockScreen);
    expect(await WorkspaceStore.exists(disk)).toBe(false);
    // and an unlocked legacy workspace (it gets a generation at unlock) deletes through the store
    const { disk: d2 } = await tabs(1);
    d2.generation = null;
    const s = await WorkspaceStore.unlock(d2, web, { passphrase: OLD });
    await s.wipe();
    expect(await WorkspaceStore.exists(d2)).toBe(false);
  });

  it('a stale lock screen (identity captured before a restore elsewhere) cannot erase the restored workspace', async () => {
    const { disk } = await tabs(1);
    const lockScreen = (await storedWipeExpectation(disk))!;
    await WorkspaceStore.restoreBackup(disk, web, await backupOf(OTHER, 4_200), { passphrase: OTHER });
    const before = await snapshot(disk);
    await expect(disk.wipeIf(lockScreen)).rejects.toEqual(stale('replaced'));
    expect(await snapshot(disk)).toBe(before);
    expect(await balances(disk, OTHER)).toEqual([4_200]);
  });
});

describe('creation repairs an interrupted older delete', () => {
  it('records, generation and revision left without a vault record are cleared atomically at create; the new workspace opens and saves', async () => {
    const { disk } = await tabs(1);
    // the state an older version's delete left when interrupted after removing the vault record
    disk.meta = null;
    expect((await disk.loadRows()).length).toBeGreaterThan(0);
    expect(await disk.loadGeneration()).not.toBeNull();
    const { store } = await WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const s = await WorkspaceStore.unlock(disk, web, { passphrase: NEW });
    expect(s.data.accounts.map((x) => x.openingBalanceCents)).toEqual([31_400]);
    await s.apply(updateSettings(s.ctx(NOW, TODAY), { minReserveCents: 3 }));
    expect((await WorkspaceStore.unlock(disk, web, { passphrase: NEW })).data.settings.minReserveCents).toBe(3);
  });

  it('create never clears an existing workspace (it is refused and nothing changes)', async () => {
    const { disk } = await tabs(1);
    const before = await snapshot(disk);
    await expect(WorkspaceStore.create(disk, web, NEW, { withRecoveryKey: false, now: NOW })).rejects.toThrow('already exists');
    await expect(disk.createWorkspace((await disk.loadVaultMeta())!, 'x')).rejects.toThrow('already exists');
    expect(await snapshot(disk)).toBe(before);
  });
});
