import { beforeEach, describe, expect, it } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { parseBackup } from '@clarity/security';
import { formFieldText, MemoryAdapter, mergeForm, onboard, updateSettings, WorkspaceStore } from '../src';

const crypto_ = createWebCryptoProvider(globalThis.crypto);
const PASS = 'correct horse battery';
const OTHER = 'other pass phrase';
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';

describe('mergeForm: newer data under an open form', () => {
  const base = { amount: '6.50', merchant: 'Shop', splits: [{ categoryId: 'a', amount: '1' }] };
  it('takes the newer value of an untouched field and keeps one only this person changed', () => {
    expect(mergeForm(base, { ...base, merchant: 'Shop renamed' }, { ...base, amount: '99.00' })).toEqual({ patch: { amount: '99.00' }, conflicts: [] });
  });
  it('asks when both changed the same field, and not when both chose the same value', () => {
    expect(mergeForm(base, { ...base, amount: '7.00' }, { ...base, amount: '99.00' })).toEqual({ patch: {}, conflicts: ['amount'] });
    expect(mergeForm(base, { ...base, amount: '99.00' }, { ...base, amount: '99.00' })).toEqual({ patch: {}, conflicts: [] });
  });
  it('compares lists by content', () => {
    expect(mergeForm(base, base, { ...base, splits: [{ categoryId: 'a', amount: '1' }] })).toEqual({ patch: {}, conflicts: [] });
    expect(mergeForm(base, base, { ...base, splits: [] })).toEqual({ patch: { splits: [] }, conflicts: [] });
  });
});

describe('restore: one step decides it', () => {
  let disk: MemoryAdapter;
  let a: WorkspaceStore;
  let text: string;
  beforeEach(async () => {
    disk = new MemoryAdapter();
    a = (await WorkspaceStore.create(disk, crypto_, PASS, { withRecoveryKey: false, now: NOW })).store;
    await a.apply(onboard(a.ctx(NOW, TODAY), { checkingBalanceCents: 120_000 }));
    const o = (await WorkspaceStore.create(new MemoryAdapter(), crypto_, OTHER, { withRecoveryKey: false, now: NOW })).store;
    await o.apply(onboard(o.ctx(NOW, TODAY), { checkingBalanceCents: 777 }));
    text = (await o.makeBackupFile('web', NOW)).text;
  });
  const opens = (passphrase: string) => WorkspaceStore.unlock(disk, crypto_, { passphrase }).then(() => true, () => false);
  const restore = () => WorkspaceStore.restoreBackup(disk, crypto_, text, { passphrase: OTHER });
  const fail = async () => { throw new Error('disk I/O error'); };

  it('storage that can write nothing after the data still gives a finished, usable restore', async () => {
    let done = false;
    const real = disk.replaceAll.bind(disk);
    disk.replaceAll = async (...x) => { await real(...x); done = true; };
    for (const step of ['getDeviceId', 'writeRows', 'writeRowsIfRevision'] as const) {
      const was = (disk[step] as (...x: unknown[]) => Promise<unknown>).bind(disk);
      (disk as unknown as Record<string, unknown>)[step] = async (...x: unknown[]) => { if (done) return fail(); return was(...x); };
    }
    const store = await restore();
    expect(store.data.accounts[0]!.openingBalanceCents).toBe(777);
    done = false; // storage works again: the restored workspace saves, and the replaced one is refused
    await store.apply(updateSettings(store.ctx(NOW, TODAY), { theme: 'dark' }));
    await expect(a.apply(updateSettings(a.ctx(NOW, TODAY), { theme: 'light' }))).rejects.toThrow();
    expect(await opens(OTHER)).toBe(true);
  });

  it('a failure before or in that step changes nothing', async () => {
    for (const step of ['getDeviceId', 'replaceAll'] as const) {
      const was = disk[step];
      (disk as unknown as Record<string, unknown>)[step] = fail;
      await expect(restore()).rejects.toThrow('disk I/O error');
      (disk as unknown as Record<string, unknown>)[step] = was;
      expect([await opens(PASS), await opens(OTHER)]).toEqual([true, false]);
    }
  });

  it('an older backup is upgraded in the same step', async () => {
    const old = JSON.parse(text) as { schemaVersion: number };
    const now = old.schemaVersion;
    old.schemaVersion = now - 1;
    text = JSON.stringify(old);
    expect(parseBackup(text).schemaVersion).toBe(now - 1);
    disk.writeRows = fail; // the separate upgrade step it used to need
    expect((await restore()).data.accounts).toHaveLength(1);
    const again = await WorkspaceStore.unlock(disk, crypto_, { passphrase: OTHER });
    expect(again.data.accounts[0]!.openingBalanceCents).toBe(777);
  });
});

it('every form field has a name and words for its values', async () => {
  const s = (await WorkspaceStore.create(new MemoryAdapter(), crypto_, PASS, { withRecoveryKey: false, now: NOW })).store;
  await s.apply(onboard(s.ctx(NOW, TODAY), { checkingBalanceCents: 1 }));
  expect(formFieldText(s.data, 'accountId', s.data.accounts[0]!.id)).toEqual({ label: 'Account', text: s.data.accounts[0]!.name });
  expect(formFieldText(s.data, 'categoryId', null).text).toBe('None');
  expect(formFieldText(s.data, 'splits', [{ categoryId: 'cat_groceries', amount: '4.00' }]).text).toContain('4.00');
  expect(formFieldText(s.data, 'kind', 'bill').text).toBe('Bill');
});
