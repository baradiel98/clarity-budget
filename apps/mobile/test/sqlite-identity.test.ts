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
