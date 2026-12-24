import { describe, expect, it, vi } from 'vitest';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import type { CryptoProvider } from '@clarity/security';
import { MemoryAdapter, WorkspaceStore, onboard, updateSettings } from '../src';

/**
 * Phase 9F: a save-safe lock (`lockWhenSettled`) never clears the master key while an encrypted write or key operation
 * is running, and no new one can start once it has been requested. Real WebCrypto provider and the in-memory adapter;
 * writes are held open with controlled promises (no real waiting).
 */
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-22';
const PASS = 'correct horse battery';
const NEXT = 'a brand new passphrase';

function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => { open = r; });
  return { p, open };
}

/** Records every key used to encrypt a record, and can hold encryption open at the nth call. */
function watchedProvider(base: CryptoProvider) {
  const w = { zeroKeySeen: false, calls: 0, holdAt: -1, hold: gate(), reached: gate() };
  const provider: CryptoProvider = {
    ...base,
    name: base.name,
    randomBytes: (n) => base.randomBytes(n),
    deriveKey: (...a) => base.deriveKey(...a),
    sha256: (d) => base.sha256(d),
    aesGcmDecrypt: (...a) => base.aesGcmDecrypt(...a),
    async aesGcmEncrypt(key, iv, pt, aad) {
      const n = w.calls++;
      if (n === w.holdAt) { w.reached.open(); await w.hold.p; }
      if (key.length === 32 && key.every((b) => b === 0)) w.zeroKeySeen = true; // the key the record is actually encrypted with
      return base.aesGcmEncrypt(key, iv, pt, aad);
    },
  };
  return { provider, w };
}

/** Storage whose next row write (or vault-meta write) can be held open or made to fail. */
class HeldAdapter extends MemoryAdapter {
  holdRows: ReturnType<typeof gate> | null = null;
  holdMeta: ReturnType<typeof gate> | null = null;
  failRows = false;
  rowWriteStarted = gate();
  metaWriteStarted = gate();
  override async writeRowsIfRevision(...a: Parameters<MemoryAdapter['writeRowsIfRevision']>) {
    if (this.holdRows) { this.rowWriteStarted.open(); await this.holdRows.p; }
    if (this.failRows) throw new Error('disk full');
    return super.writeRowsIfRevision(...a);
  }
  override async saveVaultMeta(...a: Parameters<MemoryAdapter['saveVaultMeta']>) {
    if (this.holdMeta) { this.metaWriteStarted.open(); await this.holdMeta.p; }
    return super.saveVaultMeta(...a);
  }
}

async function setup(provider: CryptoProvider = web) {
  const adapter = new HeldAdapter();
  const { store, recoveryKey } = await WorkspaceStore.create(adapter, provider, PASS, { withRecoveryKey: true, now: NOW });
  return { adapter, store, recoveryKey: recoveryKey! };
}
const ctx = (s: WorkspaceStore) => s.ctx(NOW, TODAY);
const rows = async (a: MemoryAdapter) => JSON.stringify((await a.loadRows()).sort((x, y) => `${x.table}/${x.id}`.localeCompare(`${y.table}/${y.id}`)));
const reopen = (a: MemoryAdapter, recoveryKey: string) => WorkspaceStore.unlock(a, web, { recoveryKey });

describe('save-safe lock', () => {
  it('nothing running: locks at once, synchronously, like lock()', async () => {
    const { store } = await setup();
    const done = store.lockWhenSettled();
    expect(store.isLocked).toBe(true);
    expect(store.isClosing).toBe(false);
    await expect(done).resolves.toBeUndefined();
    expect(() => store.exportMasterKey()).toThrow('Locked');
  });

  it('regression: plain lock() during a multi-record save encrypts later records with a zeroed key; lockWhenSettled never does', async () => {
    // the hazard this phase closes, shown with the immediate primitive
    {
      const { provider, w } = watchedProvider(web);
      const { store } = await setup(provider);
      w.calls = 0; w.holdAt = 1; // hold the second record's encryption
      const saved = store.apply(onboard(ctx(store), { checkingBalanceCents: 120_000 }));
      await w.reached.p;
      store.lock();
      w.hold.open();
      await saved.catch(() => undefined);
      expect(w.zeroKeySeen).toBe(true);
    }
    // the save-safe lock
    const { provider, w } = watchedProvider(web);
    const { store, adapter, recoveryKey } = await setup(provider);
    w.calls = 0; w.holdAt = 1;
    const saved = store.apply(onboard(ctx(store), { checkingBalanceCents: 120_000 }));
    await w.reached.p;
    const locked = store.lockWhenSettled();
    expect(store.isLocked).toBe(false); // key still in place while the write is active
    expect(store.isClosing).toBe(true);
    w.hold.open();
    await saved;
    await locked;
    expect(w.zeroKeySeen).toBe(false);
    expect(store.isLocked).toBe(true);
    const again = await reopen(adapter, recoveryKey); // every record decrypts with the real key
    expect(again.data.accounts.some((a) => a.openingBalanceCents === 120_000)).toBe(true);
  });

  it('no new write or key operation can start once the lock is requested; what was asked for before it completes; the key is cleared after it', async () => {
    const { store, adapter, recoveryKey } = await setup();
    adapter.holdRows = gate();
    const first = store.apply(updateSettings(ctx(store), { minReserveCents: 1111 }));
    await adapter.rowWriteStarted.p;
    const queuedBefore = store.apply(() => updateSettings(ctx(store), { minReserveCents: 2222 })); // queued, not started
    const locked = store.lockWhenSettled();
    const after = store.apply(updateSettings(ctx(store), { minReserveCents: 3333 }));
    await expect(after).rejects.toThrow('Locked');
    await expect(store.changePassphrase(PASS, NEXT)).rejects.toThrow('Locked');
    await expect(store.regenerateRecoveryKey()).rejects.toThrow('Locked');
    await expect(store.exportBackup('ios')).rejects.toThrow('Locked');
    await expect(store.reload()).rejects.toThrow('Locked');
    expect(() => store.exportMasterKey()).toThrow('Locked');
    expect(() => store.copyMasterKey()).toThrow('Locked');
    expect(store.isLocked).toBe(false);
    adapter.holdRows.open();
    adapter.holdRows = null;
    await expect(first).resolves.toBeUndefined();
    await expect(queuedBefore).resolves.toBeUndefined(); // Phase 54: asked for before the lock, so saved (it used to be dropped)
    await locked;
    expect(store.isLocked).toBe(true);
    expect((await reopen(adapter, recoveryKey)).data.settings.minReserveCents).toBe(2222); // never 3333
  });

  it('repeated lock requests during one save share one wait and lock once', async () => {
    const { store, adapter } = await setup();
    const spy = vi.spyOn(store, 'lock');
    adapter.holdRows = gate();
    const saved = store.apply(updateSettings(ctx(store), { theme: 'dark' }));
    await adapter.rowWriteStarted.p;
    const a = store.lockWhenSettled();
    const b = store.lockWhenSettled();
    const c = store.lockWhenSettled();
    expect(b).toBe(a);
    expect(c).toBe(a);
    adapter.holdRows.open();
    await saved;
    await Promise.all([a, b, c]);
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(store.lockWhenSettled()).resolves.toBeUndefined(); // already locked: nothing more
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a save that fails while the lock waits: the error reaches the caller, nothing is written, the lock still happens', async () => {
    const { store, adapter, recoveryKey } = await setup();
    const before = await rows(adapter);
    adapter.holdRows = gate();
    adapter.failRows = true;
    const saved = store.apply(updateSettings(ctx(store), { minReserveCents: 9999 }));
    await adapter.rowWriteStarted.p;
    const locked = store.lockWhenSettled();
    adapter.holdRows.open();
    await expect(saved).rejects.toThrow('disk full');
    await expect(locked).resolves.toBeUndefined(); // never rejects
    expect(store.isLocked).toBe(true);
    expect(await rows(adapter)).toBe(before);
    expect((await reopen(adapter, recoveryKey)).data.settings.minReserveCents).toBe(0);
  });

  it('a passphrase change in progress finishes before the key is cleared; the new passphrase then opens the data', async () => {
    const { store, adapter, recoveryKey } = await setup();
    adapter.holdMeta = gate();
    const changing = store.changePassphrase(PASS, NEXT);
    await adapter.metaWriteStarted.p; // the key has been re-wrapped and the new slot is being saved
    const locked = store.lockWhenSettled();
    expect(store.isClosing).toBe(true);
    expect(store.isLocked).toBe(false);
    adapter.holdMeta.open();
    await changing;
    await locked;
    expect(store.isLocked).toBe(true);
    await expect(WorkspaceStore.unlock(adapter, web, { passphrase: NEXT })).resolves.toBeTruthy();
    await expect(WorkspaceStore.unlock(adapter, web, { recoveryKey })).resolves.toBeTruthy();
  });

  it('backup export is one queued operation (no self-wait) and a lock waits for it', async () => {
    const { store, adapter } = await setup();
    const reading = gate();
    const load = adapter.loadRows.bind(adapter);
    adapter.loadRows = async () => { reading.open(); return load(); };
    const exporting = store.exportBackup('android');
    await reading.p; // the export is running
    const locked = store.lockWhenSettled();
    expect(store.isLocked).toBe(false);
    await expect(exporting).resolves.toContain('"rows"');
    await locked;
    expect(store.isLocked).toBe(true);
  });

  it('wipe waits for a running save, lets nothing new start, then deletes and locks', async () => {
    const { store, adapter } = await setup();
    adapter.holdRows = gate();
    const saved = store.apply(updateSettings(ctx(store), { theme: 'dark' }));
    await adapter.rowWriteStarted.p;
    const wiping = store.wipe();
    await expect(store.apply(updateSettings(ctx(store), { theme: 'light' }))).rejects.toThrow('Locked');
    expect(store.isLocked).toBe(false);
    adapter.holdRows.open();
    adapter.holdRows = null;
    await saved;
    await wiping;
    expect(store.isLocked).toBe(true);
    expect(await adapter.loadRows()).toEqual([]);
    expect(await WorkspaceStore.exists(adapter)).toBe(false);
  });
});
