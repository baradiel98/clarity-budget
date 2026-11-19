import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createNobleProvider } from '@clarity/security/noble';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { WrongSecretError, type VaultMeta } from '@clarity/security';
import { MemoryAdapter, PassphrasePolicyError, RecoveryResetNotAllowedError, recoveryResetError, WorkspaceStore, addTransaction, onboard, setInsightState } from '../src';

/**
 * Phase 8B: after unlocking with the recovery key, set a new passphrase without the old one. The master key is
 * re-wrapped (one vault-meta write); records are never re-encrypted; the recovery key keeps working.
 * Real crypto providers (WebCrypto as on the web, noble as on mobile) and the in-memory storage adapter.
 */
const noble = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-09-03';
const OLD = 'correct horse battery';
const NEW = 'a brand new passphrase';
const json = (x: unknown) => JSON.stringify(x);
/** Order-independent comparison of workspace data (storage returns rows in its own order), as in data.test.ts. */
const norm = (d: object) => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? [...v].sort((a, b) => (a.id < b.id ? -1 : 1)) : v]))));

/** Storage whose next vault-meta write fails (an interrupted save), like a closed tab or a full disk. */
class FlakyMetaAdapter extends MemoryAdapter {
  failNextMeta = false;
  override async saveVaultMeta(meta: VaultMeta) {
    if (this.failNextMeta) { this.failNextMeta = false; throw new Error('Simulated storage failure'); }
    return super.saveVaultMeta(meta);
  }
}

async function workspace(provider = noble) {
  const adapter = new FlakyMetaAdapter();
  const { store, recoveryKey } = await WorkspaceStore.create(adapter, provider, OLD, { withRecoveryKey: true, now: NOW });
  await store.apply(onboard(store.ctx(NOW, TODAY), { checkingBalanceCents: 120000, bill: { name: 'Rent', amountCents: 140000, date: '2026-10-01', monthly: true } }), { now: NOW });
  const acct = store.data.accounts[0]!.id;
  await store.apply(addTransaction(store.ctx(NOW, TODAY), { kind: 'expense', accountId: acct, date: TODAY, amountCents: 4512, merchant: 'Grocer', categoryId: 'cat_groceries' }).ops, { now: NOW });
  await store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: 'recurring:USD:grocer:monthly', fingerprint: 'f', evidenceTxIds: [store.data.transactions[0]!.id] }, 'dismissed'), { now: NOW });
  expect(store.data.insightStates).toHaveLength(1);
  const data = store.data;
  store.lock();
  return { adapter, provider, recoveryKey: recoveryKey!, data };
}
const unlock = (w: Awaited<ReturnType<typeof workspace>>, how: Parameters<typeof WorkspaceStore.unlock>[2]) => WorkspaceStore.unlock(w.adapter, w.provider, how);

describe('recovery-key session: set a new passphrase', () => {
  for (const [name, provider] of [['WebCrypto (web)', web], ['noble (mobile)', noble]] as const) {
    it(`${name}: the new passphrase unlocks the same data, the old one doesn't, the recovery key still does; records untouched`, async () => {
      const w = await workspace(provider);
      const rowsBefore = json(await w.adapter.loadRows());
      const metaBefore = (await w.adapter.loadVaultMeta())!;
      const s = await unlock(w, { recoveryKey: w.recoveryKey });
      expect(s.unlockedWithRecoveryKey).toBe(true);
      await s.resetPassphraseWithRecoveryKey(w.recoveryKey.toLowerCase().replace(/-/g, ''), NEW, NOW + 1); // same leniency as unlocking
      expect(s.unlockedWithRecoveryKey).toBe(false); // the recovery-only path closes once a passphrase is set
      // records: byte-for-byte the same rows (re-wrap only); the recovery slot is the same slot
      expect(json(await w.adapter.loadRows())).toBe(rowsBefore);
      const metaAfter = (await w.adapter.loadVaultMeta())!;
      expect(metaAfter.vaultId).toBe(metaBefore.vaultId);
      expect(metaAfter.slots.find((x) => x.type === 'recovery')).toEqual(metaBefore.slots.find((x) => x.type === 'recovery'));
      expect(metaAfter.slots.filter((x) => x.type === 'passphrase')).toHaveLength(1);
      expect(metaAfter.slots.find((x) => x.type === 'passphrase')!.wrappedKey).not.toBe(metaBefore.slots.find((x) => x.type === 'passphrase')!.wrappedKey);
      expect(json(metaAfter)).not.toContain(NEW);
      s.lock();
      expect(norm((await unlock(w, { passphrase: NEW })).data)).toEqual(norm(w.data));
      await expect(unlock(w, { passphrase: OLD })).rejects.toThrow(WrongSecretError);
      expect(norm((await unlock(w, { recoveryKey: w.recoveryKey })).data)).toEqual(norm(w.data));
    });
  }

  it('a wrong recovery key changes nothing; the session can try again', async () => {
    const w = await workspace();
    const s = await unlock(w, { recoveryKey: w.recoveryKey });
    const meta = json(await w.adapter.loadVaultMeta());
    const other = await workspace(); // a real recovery key, but for different data
    for (const bad of ['AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH', other.recoveryKey, 'not a key']) {
      const e = await s.resetPassphraseWithRecoveryKey(bad, NEW, NOW + 1).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(WrongSecretError);
      expect(recoveryResetError(e).field).toBe('key');
      expect(recoveryResetError(e).message).toMatch(/Nothing was changed\.$/);
      expect(json(await w.adapter.loadVaultMeta())).toBe(meta);
    }
    expect(s.unlockedWithRecoveryKey).toBe(true);
    await s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1);
    expect(norm((await unlock(w, { passphrase: NEW })).data)).toEqual(norm(w.data));
  });

  it('a new passphrase that breaks the rules is refused with the usual message; nothing changes', async () => {
    const w = await workspace();
    const s = await unlock(w, { recoveryKey: w.recoveryKey });
    const meta = json(await w.adapter.loadVaultMeta());
    for (const [bad, msg] of [['short', 'Use at least 10 characters.'], ['12345678901', 'A number-only PIN is too easy to guess. Add letters or words.'], ['password123', 'This is a commonly used password. Choose something else.']]) {
      const e = await s.resetPassphraseWithRecoveryKey(w.recoveryKey, bad!, NOW + 1).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(PassphrasePolicyError);
      expect(recoveryResetError(e)).toEqual({ field: 'passphrase', message: msg });
    }
    expect(json(await w.adapter.loadVaultMeta())).toBe(meta);
    expect(norm((await unlock(w, { passphrase: OLD })).data)).toEqual(norm(w.data));
  });

  it('an interrupted save leaves the old passphrase working and the session able to retry', async () => {
    const w = await workspace();
    const s = await unlock(w, { recoveryKey: w.recoveryKey });
    const meta = json(await w.adapter.loadVaultMeta());
    w.adapter.failNextMeta = true;
    const e = await s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1).catch((x: unknown) => x);
    expect((e as Error).message).toBe('Simulated storage failure');
    expect(recoveryResetError(e)).toEqual({ field: 'form', message: 'The new passphrase wasn’t saved. Your old passphrase and your recovery key still work. Try again.' });
    expect(json(await w.adapter.loadVaultMeta())).toBe(meta);
    expect(json(s.vaultMeta)).toBe(meta);
    expect(s.unlockedWithRecoveryKey).toBe(true);
    expect(norm((await unlock(w, { passphrase: OLD })).data)).toEqual(norm(w.data));
    await expect(unlock(w, { passphrase: NEW })).rejects.toThrow(WrongSecretError);
    await s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 2);
    expect(norm((await unlock(w, { passphrase: NEW })).data)).toEqual(norm(w.data));
  });

  it('uses the key slots as stored now: a passphrase change saved by another tab is replaced, the recovery slot kept', async () => {
    const w = await workspace();
    const a = await unlock(w, { recoveryKey: w.recoveryKey });
    const b = await unlock(w, { passphrase: OLD });
    await b.changePassphrase(OLD, 'another tab passphrase', NOW + 1);
    await a.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 2);
    expect(norm((await unlock(w, { passphrase: NEW })).data)).toEqual(norm(w.data));
    await expect(unlock(w, { passphrase: 'another tab passphrase' })).rejects.toThrow(WrongSecretError);
    expect(norm((await unlock(w, { recoveryKey: w.recoveryKey })).data)).toEqual(norm(w.data));
  });
});

describe('only a session unlocked with the recovery key', () => {
  it('passphrase, remembered-device/biometric (master key) and newly created sessions are refused, even with the right recovery key', async () => {
    const w = await workspace();
    const meta = json(await w.adapter.loadVaultMeta());
    const byPass = await unlock(w, { passphrase: OLD });
    const mk = byPass.copyMasterKey();
    const byDevice = await unlock(w, { masterKey: mk });
    const created = await WorkspaceStore.create(new MemoryAdapter(), noble, OLD, { withRecoveryKey: true, now: NOW });
    for (const s of [byPass, byDevice, created.store]) {
      expect(s.unlockedWithRecoveryKey).toBe(false);
      await expect(s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1)).rejects.toThrow(RecoveryResetNotAllowedError);
    }
    await expect(created.store.resetPassphraseWithRecoveryKey(created.recoveryKey!, NEW, NOW + 1)).rejects.toThrow(RecoveryResetNotAllowedError);
    expect(json(await w.adapter.loadVaultMeta())).toBe(meta);
  });

  it('a lock ends it: the locked store refuses, and a new unlock decides afresh', async () => {
    const w = await workspace();
    const s = await unlock(w, { recoveryKey: w.recoveryKey });
    s.lock();
    expect(s.unlockedWithRecoveryKey).toBe(false);
    await expect(s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1)).rejects.toThrow();
    expect((await unlock(w, { passphrase: OLD })).unlockedWithRecoveryKey).toBe(false);
  });

  it('restoring a backup with the recovery key counts; with the passphrase it does not', async () => {
    const w = await workspace();
    const backup = await (await unlock(w, { passphrase: OLD })).exportBackup('test', NOW);
    const byKey = await WorkspaceStore.restoreBackup(new MemoryAdapter('a'), noble, backup, { recoveryKey: w.recoveryKey });
    expect(byKey.unlockedWithRecoveryKey).toBe(true);
    const byPass = await WorkspaceStore.restoreBackup(new MemoryAdapter('b'), noble, backup, { passphrase: OLD });
    expect(byPass.unlockedWithRecoveryKey).toBe(false);
    await expect(byPass.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1)).rejects.toThrow(RecoveryResetNotAllowedError);
  });
});

describe('backups', () => {
  it('a backup made before the reset still restores (old passphrase or recovery key); one made after uses the new passphrase', async () => {
    const w = await workspace(web);
    const before = await (await unlock(w, { passphrase: OLD })).exportBackup('test', NOW);
    const s = await unlock(w, { recoveryKey: w.recoveryKey });
    await s.resetPassphraseWithRecoveryKey(w.recoveryKey, NEW, NOW + 1);
    const after = await s.exportBackup('test', NOW + 2);
    const strip = (d: typeof w.data) => norm({ ...d, settings: { ...d.settings, lastBackupAt: null, txSinceBackup: 0, updatedAt: 0 } });
    for (const secret of [{ passphrase: OLD }, { recoveryKey: w.recoveryKey }]) {
      expect(strip((await WorkspaceStore.restoreBackup(new MemoryAdapter(), noble, before, secret)).data)).toEqual(strip(w.data));
    }
    expect(strip((await WorkspaceStore.restoreBackup(new MemoryAdapter(), noble, after, { passphrase: NEW })).data)).toEqual(strip(w.data));
    expect(strip((await WorkspaceStore.restoreBackup(new MemoryAdapter(), noble, after, { recoveryKey: w.recoveryKey })).data)).toEqual(strip(w.data));
    await expect(WorkspaceStore.restoreBackup(new MemoryAdapter(), noble, after, { passphrase: OLD })).rejects.toThrow(WrongSecretError);
    expect(after).not.toContain(NEW);
  });
});
