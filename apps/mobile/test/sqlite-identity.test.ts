import { onboard, updateSettings, WorkspaceChangedError, WorkspaceStore } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { dbs, sqliteMock } from './fakeSqlite';

jest.mock('expo-sqlite', () => require('./fakeSqlite').sqliteMock);
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));

import { SQLiteAdapter } from '../src/platform/sqliteAdapter';

/**
 * Phase 9I: the SQLite adapter implements the same workspace-identity guards as the web adapter (one exclusive
 * transaction per check-and-write). A phone runs one app process, so this is about keeping the shared store contract,
 * not about tabs. In-memory SQLite stand-in (test/fakeSqlite.ts), not a device.
 */
jest.setTimeout(120_000);
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';
void sqliteMock;

describe('SQLiteAdapter workspace identity', () => {
  beforeEach(() => dbs.clear());

  it('a create stores a generation; two stores over one database: stale key slots and a restore are refused, nothing written', async () => {
    const disk = new SQLiteAdapter('t.db');
    const { store: a } = await WorkspaceStore.create(disk, web, 'correct horse battery', { withRecoveryKey: true, now: NOW });
    await a.apply(onboard(a.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
    expect(await disk.loadGeneration()).toMatch(/^[0-9a-f]{32}$/);
    const b = await WorkspaceStore.unlock(disk, web, { passphrase: 'correct horse battery' });
    await a.changePassphrase('correct horse battery', 'a brand new passphrase');
    const meta = JSON.stringify(await disk.loadVaultMeta());
    await expect(b.regenerateRecoveryKey()).rejects.toBeInstanceOf(WorkspaceChangedError);
    expect(JSON.stringify(await disk.loadVaultMeta())).toBe(meta);
    await expect(WorkspaceStore.unlock(disk, web, { passphrase: 'a brand new passphrase' })).resolves.toBeTruthy();
    await expect(WorkspaceStore.create(disk, web, 'x'.repeat(12), { withRecoveryKey: false, now: NOW })).rejects.toThrow('already exists');

    const c = await WorkspaceStore.unlock(disk, web, { passphrase: 'a brand new passphrase' });
    const file = await c.exportBackup('ios');
    const genBefore = await disk.loadGeneration();
    await WorkspaceStore.restoreBackup(disk, web, file, { passphrase: 'a brand new passphrase' });
    expect(await disk.loadGeneration()).not.toBe(genBefore);
    await expect(c.apply(updateSettings(c.ctx(NOW, TODAY), { minReserveCents: 5 }))).rejects.toBeInstanceOf(WorkspaceChangedError);
  });

  it('a workspace stored before Phase 9I (no generation) gets one at unlock', async () => {
    const disk = new SQLiteAdapter('legacy.db');
    await WorkspaceStore.create(disk, web, 'correct horse battery', { withRecoveryKey: false, now: NOW });
    dbs.get('legacy.db')!.meta.delete('generation');
    expect(await disk.loadGeneration()).toBeNull();
    await WorkspaceStore.unlock(disk, web, { passphrase: 'correct horse battery' });
    expect(await disk.loadGeneration()).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('SQLiteAdapter conditional delete (Phase 9K)', () => {
  beforeEach(() => dbs.clear());
  const PASS = 'correct horse battery';

  it('a mismatched identity is refused in the exclusive transaction: nothing changes, the file stays', async () => {
    const disk = new SQLiteAdapter('d1.db');
    const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }));
    const db = dbs.get('d1.db')!;
    const before = JSON.stringify([[...db.meta], [...db.rows]]);
    const meta = (await disk.loadVaultMeta())!;
    await expect(disk.wipeIf({ vaultId: meta.vaultId, generation: 'not-it' })).rejects.toBeInstanceOf(WorkspaceChangedError);
    expect(JSON.stringify([[...db.meta], [...db.rows]])).toBe(before);
    expect(dbs.has('d1.db')).toBe(true);
    await expect(WorkspaceStore.unlock(disk, web, { passphrase: PASS })).resolves.toBeTruthy();
  });

  it('a write failing inside the delete transaction rolls everything back (no partial delete)', async () => {
    const disk = new SQLiteAdapter('d2.db');
    const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }));
    const db = dbs.get('d2.db')!;
    const before = JSON.stringify([[...db.meta], [...db.rows]]);
    db.failAfter = 0; // the first write inside the transaction (the key-slot overwrite) fails
    await expect(store.wipe()).rejects.toThrow('disk full');
    db.failAfter = null;
    expect(JSON.stringify([[...db.meta], [...db.rows]])).toBe(before);
    expect(store.isLocked).toBe(false);
    await expect(WorkspaceStore.unlock(disk, web, { passphrase: PASS })).resolves.toBeTruthy();
  });

  it('Phase 11D: a restore interrupted at any write leaves the current workspace exactly as it was; then it restores', async () => {
    const other = await WorkspaceStore.create(new SQLiteAdapter('r1.db'), web, 'the other passphrase', { withRecoveryKey: false, now: NOW });
    await other.store.apply(onboard(other.store.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const { text } = await other.store.makeBackupFile('android', NOW);
    const disk = new SQLiteAdapter('r2.db');
    const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }));
    const db = dbs.get('r2.db')!;
    const before = JSON.stringify([[...db.meta], [...db.rows]]);
    const rows = JSON.parse(text).rows.length as number;
    for (const at of [0, 3, 3 + Math.floor(rows / 2), 3 + rows]) { // the revision, the first record, half way, the key slots
      Object.assign(db, { failAfter: at, writes: 0 });
      await expect(WorkspaceStore.restoreBackup(disk, web, text, { passphrase: 'the other passphrase' })).rejects.toThrow('disk full');
      expect(JSON.stringify([[...db.meta], [...db.rows]])).toBe(before);
    }
    db.failAfter = null;
    expect((await WorkspaceStore.unlock(disk, web, { passphrase: PASS })).data.accounts.map((a) => a.openingBalanceCents)).toEqual([50_000]);
    const back = await WorkspaceStore.restoreBackup(disk, web, text, { passphrase: 'the other passphrase' });
    expect(back.data).toEqual((await WorkspaceStore.unlock(new SQLiteAdapter('r1.db'), web, { passphrase: 'the other passphrase' })).data);
  });

  it('a normal delete removes the workspace and the file; onboarding a new workspace afterwards works', async () => {
    const disk = new SQLiteAdapter('d3.db');
    const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }));
    await store.wipe();
    expect(dbs.has('d3.db')).toBe(false);
    expect(await WorkspaceStore.exists(disk)).toBe(false);
    const { store: n } = await WorkspaceStore.create(disk, web, 'a brand new passphrase', { withRecoveryKey: false, now: NOW });
    await n.apply(onboard(n.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const again = await WorkspaceStore.unlock(disk, web, { passphrase: 'a brand new passphrase' });
    expect(again.data.accounts.map((a) => a.openingBalanceCents)).toEqual([31_400]);
  });

  it('records left by an interrupted older delete (no vault record) are cleared at create; the new workspace opens and saves', async () => {
    const disk = new SQLiteAdapter('d4.db');
    const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
    await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 50_000 }));
    const db = dbs.get('d4.db')!;
    db.meta.delete('vault'); // what the old two-statement delete could leave if the app was stopped in between
    expect(db.rows.size).toBeGreaterThan(0);
    const { store: n } = await WorkspaceStore.create(disk, web, 'a brand new passphrase', { withRecoveryKey: false, now: NOW });
    await n.apply(onboard(n.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    const again = await WorkspaceStore.unlock(disk, web, { passphrase: 'a brand new passphrase' });
    expect(again.data.accounts.map((a) => a.openingBalanceCents)).toEqual([31_400]);
    await again.apply(updateSettings(again.ctx(NOW, TODAY), { minReserveCents: 7 }));
  });
});
