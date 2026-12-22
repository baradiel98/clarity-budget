import { afterEach, describe, expect, it } from 'vitest';
import { setSecurityLanguage } from '@clarity/security';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { setLocale } from '@clarity/shared';
import { canonicalJSON, MemoryAdapter, onboard, WorkspaceStore } from '../src';

/** Live check of 24ef17a: a backup with one damaged record said only "Decryption failed", in English in both languages. */
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000, TODAY = '2026-11-22', PASS = 'river otter lantern';
const EN = 'Part of this backup is damaged, so it can’t be restored. Nothing was changed. Try another backup file.';
const ES = 'Parte de esta copia de seguridad está dañada, así que no se puede restaurar. No se cambió nada. Prueba con otro archivo de copia de seguridad.';
const language = (l: 'en' | 'es') => { setLocale(l); setSecurityLanguage(l); };
afterEach(() => language('en'));
async function made(cents: number) {
  const disk = new MemoryAdapter();
  const { store } = await WorkspaceStore.create(disk, web, PASS, { withRecoveryKey: false, now: NOW });
  await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: cents }));
  return { disk, store };
}
const held = async (d: MemoryAdapter) => canonicalJSON({ meta: await d.loadVaultMeta(), gen: await d.loadGeneration(), rev: await d.loadRevision(), rows: await d.loadRows() });

describe('a damaged record', () => {
  it.each([['its data altered', (ct: string) => (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1)], ['its data cut short', (ct: string) => ct.slice(0, 8)], ['its data not readable at all', () => '***']])('%s: a clear message in both languages, and nothing changes', async (_n, damage) => {
    const file = JSON.parse((await (await made(5_000)).store.makeBackupFile('web', NOW)).text);
    file.rows[1].ct = damage(file.rows[1].ct);
    const { disk } = await made(120_000), before = await held(disk);
    for (const [l, words] of [['en', EN], ['es', ES]] as const) {
      language(l);
      await expect(WorkspaceStore.restoreBackup(disk, web, JSON.stringify(file), { passphrase: PASS })).rejects.toThrow(words);
    }
    expect(await held(disk)).toBe(before);
    language('en');
    await expect(WorkspaceStore.restoreBackup(disk, web, JSON.stringify(file), { passphrase: 'something else entirely' })).rejects.toThrow('That passphrase is not correct.');
  });
  it('in the data on this device: said when it is opened, in both languages', async () => {
    const { disk } = await made(5_000), rows = await disk.loadRows();
    rows[1]!.ct = (rows[1]!.ct[0] === 'A' ? 'B' : 'A') + rows[1]!.ct.slice(1);
    await disk.replaceAll((await disk.loadVaultMeta())!, rows, (await disk.loadGeneration())!, (await disk.loadRevision())!);
    await expect(WorkspaceStore.unlock(disk, web, { passphrase: PASS })).rejects.toThrow('Some of this data is damaged and can’t be opened.');
    language('es');
    await expect(WorkspaceStore.unlock(disk, web, { passphrase: PASS })).rejects.toThrow('Algunos de estos datos están dañados y no se pueden abrir.');
  });
});
