import { describe, expect, it } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { backupDue, MemoryAdapter, onboard, updateSettings, WorkspaceStore } from '../src';

/** Phase 11B: a backup is recorded only when confirmed; another tab's save can be shown without weakening any write check. */
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const DAY = 86_400_000;
const TODAY = '2026-11-22';
const PASS = 'correct horse battery';

async function twoTabs() {
  const disk = new MemoryAdapter();
  const { store: a } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
  await a.apply(onboard(a.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
  const b = await WorkspaceStore.unlock(disk, web, { passphrase: PASS });
  return { disk, a, b };
}
const reserve = (s: WorkspaceStore, cents: number) => s.apply(updateSettings(s.ctx(NOW, TODAY), { minReserveCents: cents }), { undoLabel: 'Reserve' });
const setChanges = (s: WorkspaceStore, n: number) => s.apply([{ t: 'put', table: 'settings', value: { ...s.data.settings, txSinceBackup: n } }]);

describe('backup: made, then confirmed', () => {
  it('making the file records nothing; confirming records when it was made', async () => {
    const { a, disk } = await twoTabs();
    const revision = await disk.loadRevision();
    const { text, receipt } = await a.makeBackupFile('web', NOW + 1);
    expect(await disk.loadRevision()).toBe(revision);
    expect(a.data.settings.lastBackupAt).toBeNull();
    await a.confirmBackup(receipt, NOW + DAY);
    expect(a.data.settings.lastBackupAt).toBe(NOW + 1);
    const restored = await WorkspaceStore.restoreBackup(new MemoryAdapter('other'), web, text, { passphrase: PASS });
    expect(restored.data.accounts).toEqual(a.data.accounts);
  });

  it('changes made between the file and the confirmation still count towards the reminder', async () => {
    const { a } = await twoTabs();
    await setChanges(a, 40);
    const { receipt } = await a.makeBackupFile('web', NOW);
    await setChanges(a, 43); // three more changes, not in the file
    await a.confirmBackup(receipt);
    expect(a.data.settings.txSinceBackup).toBe(3);
  });

  it('confirming an older file never replaces a newer backup date', async () => {
    const { a } = await twoTabs();
    const older = await a.makeBackupFile('web', NOW);
    const newer = await a.makeBackupFile('web', NOW + DAY);
    await a.confirmBackup(newer.receipt, NOW + 2 * DAY);
    await a.confirmBackup(older.receipt, NOW + 2 * DAY);
    expect(a.data.settings.lastBackupAt).toBe(NOW + DAY);
  });

  it('a last-backup date in the future (the clock was set back) does not block a new one', async () => {
    const { a } = await twoTabs();
    await a.confirmBackup((await a.makeBackupFile('web', NOW + 30 * DAY)).receipt, NOW + 30 * DAY);
    await a.confirmBackup((await a.makeBackupFile('web', NOW)).receipt, NOW + 1);
    expect(a.data.settings.lastBackupAt).toBe(NOW);
  });

  it('after another tab saved: the file has its change, and confirming keeps it', async () => {
    const { a, b, disk } = await twoTabs();
    await reserve(b, 30_000);
    const { text, receipt } = await a.makeBackupFile('web', NOW);
    const restored = await WorkspaceStore.restoreBackup(new MemoryAdapter('other'), web, text, { passphrase: PASS });
    expect(restored.data.settings.minReserveCents).toBe(30_000);
    await a.confirmBackup(receipt);
    const now = await WorkspaceStore.unlock(disk, web, { passphrase: PASS });
    expect(now.data.settings).toMatchObject({ minReserveCents: 30_000, lastBackupAt: NOW });
  });

  it('a tab whose workspace was replaced makes no file (its keys could not open those rows) and locks', async () => {
    const { a, b, disk } = await twoTabs();
    await b.wipe();
    const { store: c } = await WorkspaceStore.create(disk, web, 'another passphrase here', { withRecoveryKey: false, now: NOW });
    await c.apply(onboard(c.ctx(NOW, TODAY), { checkingBalanceCents: 31_400 }));
    await expect(a.makeBackupFile('web')).rejects.toMatchObject({ name: 'WorkspaceChangedError' });
    await a.lockWhenSettled();
    expect(a.isLocked).toBe(true);
  });

  it('the reminder stays until the confirmation', async () => {
    const { a } = await twoTabs();
    const withTx = () => ({ ...a.data, transactions: [{}] as unknown as typeof a.data.transactions });
    const { receipt } = await a.makeBackupFile('web', NOW);
    expect(backupDue(withTx(), NOW).due).toBe(true);
    await a.confirmBackup(receipt);
    expect(backupDue(withTx(), NOW).due).toBe(false);
  });
});

describe('showing another tab’s change', () => {
  it('current, refreshed: the newest data, and the undo history of the old data is gone', async () => {
    const { a, b } = await twoTabs();
    await reserve(b, 10_000);
    expect(await b.refreshIfChanged(() => true)).toBe('current');
    expect(b.canUndo).not.toBeNull();
    await a.refreshIfChanged(() => true);
    await reserve(a, 30_000);
    expect(await b.refreshIfChanged(() => true)).toBe('refreshed');
    expect(b.data.settings.minReserveCents).toBe(30_000);
    expect(b.canUndo).toBeNull();
  });

  it('held while a form is open: data and revision stay, and that form’s save is still refused', async () => {
    const { a, b, disk } = await twoTabs();
    await reserve(a, 30_000);
    expect(await b.refreshIfChanged(() => false)).toBe('held');
    expect(b.data.settings.minReserveCents).toBe(0);
    await expect(reserve(b, 5_000)).rejects.toMatchObject({ name: 'StaleDataError' });
    expect((await WorkspaceStore.unlock(disk, web, { passphrase: PASS })).data.settings.minReserveCents).toBe(30_000);
  });

  it('a form opened while the new data is being read is also respected', async () => {
    const { a, b } = await twoTabs();
    await reserve(a, 30_000);
    let asked = 0;
    expect(await b.refreshIfChanged(() => ++asked === 1)).toBe('held');
    expect(asked).toBe(2);
    expect(b.data.settings.minReserveCents).toBe(0);
    await expect(reserve(b, 5_000)).rejects.toMatchObject({ name: 'StaleDataError' });
  });

  it('a save tells the session (to tell other tabs); a refresh and a refused save do not', async () => {
    const { a, b } = await twoTabs();
    const seen: string[] = [];
    b.onWorkspaceEvent((e) => seen.push(e.type));
    await reserve(a, 30_000);
    await b.refreshIfChanged(() => true);
    expect(seen).toEqual([]);
    await reserve(b, 20_000);
    expect(seen).toEqual(['saved']);
    await expect(reserve(a, 1)).rejects.toThrow();
    expect(seen).toEqual(['saved']);
  });
});
