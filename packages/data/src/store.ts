import { TABLES, type ISODate, type TableName, type WorkspaceData, tr } from '@clarity/shared';
import {
  BackupFormatError, changePassphrase, checkPassphrase, createVault, decryptRecord, encryptRecord, hasRecoveryKey, makeBackup, parseBackup, regenerateRecoveryKey,
  removeRecoveryKey, serializeBackup, tombstone, unlockWithPassphrase, unlockWithRecoveryKey, type BackupFile, type CryptoProvider,
  type EncryptedRow, type VaultMeta,
} from '@clarity/security';
import { makeIdFactory } from '@clarity/shared';
import { slotsFingerprint, WorkspaceChangedError, workspaceChange, type StorageAdapter, type WorkspaceChange, type WorkspaceIdentity } from './adapter';
import { defaultSettings, type Ctx } from './commands';
import { migrate, SCHEMA_VERSION, SchemaTooNewError } from './migrations';
import { applyOps, emptyWorkspace, leavesLooseEnds, looseEnds, rowChanges, undoOps, type RowChange, type Op } from './ops';

const META_TABLE = '_meta';
const SCHEMA_ID = 'schema';

export type Unlock = { passphrase: string } | { recoveryKey: string } | { masterKey: Uint8Array };

/** Phase 9I: told to the session: this store no longer matches storage and is locking itself (save-safe). */
export type WorkspaceEvent = { type: 'invalidated'; change: WorkspaceChange } | { type: 'key-slots-changed'; before: WorkspaceRef } | { type: 'saved' };

/** Phase 11B: a backup that was made but not yet known to be kept (see `makeBackupFile`). No secrets. */
export interface BackupReceipt {
  madeAt: number;
  /** `txSinceBackup` in the backed-up data: changes counted after it stay counted. */
  changes: number;
}

/** Phase 9I: which workspace and key slots a store holds, for matching cross-tab messages. No secrets. */
export interface WorkspaceRef {
  vaultId: string;
  generation: string;
  slots: string;
}

/** A random workspace generation (Phase 9I). */
function newGeneration(provider: CryptoProvider): string {
  return Array.from(provider.randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Phase 4A.5.14: another tab or window changed the workspace after this copy was loaded, so this change was NOT saved
 * (it was decided against old data). The store has reloaded the latest data; the user reviews and tries again.
 */
export class StaleDataError extends Error {
  constructor() {
    super(tr('Clarity was changed in another tab or window, so this change was not saved. The latest data is now shown; check it and try again.', 'Clarity se cambió en otra pestaña o ventana, así que este cambio no se guardó. Ahora se muestran los datos más recientes; revísalos e inténtalo de nuevo.'));
    this.name = 'StaleDataError';
  }
}

/**
 * Phase 8B: how the open session was unlocked. Only the store sets it, from the secret it actually verified:
 * 'recovery_key' only after `unlockWithRecoveryKey` (unlock, or restore) succeeded for this vault.
 */
export type UnlockMethod = 'passphrase' | 'recovery_key' | 'device_key' | 'created';

/** Phase 8B: the recovery-only passphrase reset was asked for in a session not unlocked with the recovery key. */
export class RecoveryResetNotAllowedError extends Error {
  constructor() {
    super(tr('Setting a new passphrase without the current one is only possible after unlocking with your recovery key.', 'Crear una frase de contraseña nueva sin la actual solo es posible después de desbloquear con tu clave de recuperación.'));
    this.name = 'RecoveryResetNotAllowedError';
  }
}

/** Phase 8B: the new passphrase doesn't meet the passphrase rules (`checkPassphrase`); the message says why. */
export class PassphrasePolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PassphrasePolicyError';
  }
}

/** Phase 12B: a change that can't be undone without losing something newer. Nothing was changed; the message says why. */
export class UndoError extends Error {
  constructor(why: 'gone' | 'newer' | 'edited' | 'covered' | 'needed') {
    super(why === 'gone'
      ? tr('This can’t be undone any more: Clarity has loaded newer data since. Nothing was changed.', 'Esto ya no se puede deshacer: Clarity cargó datos más recientes después. No se cambió nada.')
      : why === 'newer'
        ? tr('Something else was changed after this. Undo that first. Nothing was changed.', 'Después de esto se cambió otra cosa. Deshaz eso primero. No se cambió nada.')
        : why === 'covered'
          ? tr('Your newest change can’t be undone with this shortcut. Nothing was changed.', 'Tu cambio más reciente no se puede deshacer con este atajo. No se cambió nada.')
          : why === 'needed'
            ? tr('This can’t be undone: it would leave something without what it belongs to, like a return without its payment. Nothing was changed.', 'Esto no se puede deshacer: dejaría algo sin aquello a lo que pertenece, como una devolución sin su pago. No se cambió nada.')
            : tr('This can’t be undone: the same details were changed again since. Nothing was changed.', 'Esto no se puede deshacer: los mismos datos se volvieron a cambiar después. No se cambió nada.'));
    this.name = 'UndoError';
  }
}

export interface UndoEntry {
  label: string;
  changes: RowChange[];
  /** Phase 54: what was already missing its record before this change (see `leavesLooseEnds`). */
  known: ReadonlySet<string>;
  /** Phase 54: a change that offers no Undo was saved after this one, so this is not the newest change any more. */
  covered?: boolean;
}

/** `own`: a record the app keeps by itself (the daily record), not something the person did. */
export interface ApplyOptions { undoLabel?: string; now?: number; own?: boolean }

/**
 * An unlocked workspace: decrypted data in memory, encrypted rows on disk.
 * Every change is a list of ops, encrypted and written atomically, then applied in memory.
 */
export class WorkspaceStore {
  private listeners = new Set<() => void>();
  private undoStack: UndoEntry[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private locked = false;
  /**
   * Phase 9F: set the moment a save-safe lock is requested (`lockWhenSettled`). From then on no new write or key
   * operation may be asked for; those asked for before it finish, then the key is cleared. `pending` counts them, from
   * the moment they are asked for (Phase 54: it used to count from their turn, and the ones still waiting were dropped).
   */
  private closing = false;
  private closingDone: Promise<void> | null = null;
  private pending = 0;
  /** Phase 9I: the workspace generation this store opened (see WorkspaceIdentity). */
  private generation = '';
  /** Phase 9I: set once this store finds the workspace changed elsewhere (then it locks itself, save-safe). */
  private staleChange: WorkspaceChange | null = null;
  private workspaceListeners = new Set<(e: WorkspaceEvent) => void>();
  /** Phase 9K: a delete in progress (repeated requests share it). */
  private wiping: Promise<void> | null = null;
  /** Phase 4A.5.14: the storage revision this copy of the data corresponds to (see StorageAdapter.writeRowsIfRevision). */
  private revision: string | null = null;
  /** Phase 12B: how many times this store has replaced its data with newer data from storage (see `apply`). */
  private loads = 0;
  /** Phase 8B: set by the static constructors only (see UnlockMethod). */
  private unlockMethod: UnlockMethod = 'created';

  private constructor(
    private adapter: StorageAdapter,
    private provider: CryptoProvider,
    private meta: VaultMeta,
    private mk: Uint8Array,
    private deviceId: string,
    private _data: WorkspaceData,
  ) {}

  // ─── lifecycle ───

  static async exists(adapter: StorageAdapter): Promise<boolean> {
    return (await adapter.loadVaultMeta()) !== null;
  }

  static async create(
    adapter: StorageAdapter,
    provider: CryptoProvider,
    passphrase: string,
    opts: { withRecoveryKey: boolean; now: number; baseCurrency?: string },
  ): Promise<{ store: WorkspaceStore; recoveryKey: string | null }> {
    if (await adapter.loadVaultMeta()) throw new Error(tr('A workspace already exists on this device.', 'Ya existe un espacio de trabajo en este dispositivo.'));
    const v = await createVault(provider, passphrase, { withRecoveryKey: opts.withRecoveryKey, now: opts.now });
    const deviceId = await adapter.getDeviceId();
    const data = emptyWorkspace(defaultSettings(opts.now, opts.baseCurrency));
    const store = new WorkspaceStore(adapter, provider, v.meta, v.masterKey, deviceId, data);
    // Write meta first (Phase 9I: with a new generation, refused if a workspace exists), then settings + schema rows.
    store.generation = newGeneration(provider);
    await adapter.createWorkspace(v.meta, store.generation);
    await adapter.writeRows([await store.encryptSchema(opts.now), await store.encrypt('settings', 'settings', data.settings, opts.now)]);
    store.revision = await adapter.loadRevision();
    store.unlockMethod = 'created';
    return { store, recoveryKey: v.recoveryKey };
  }

  static async unlock(adapter: StorageAdapter, provider: CryptoProvider, how: Unlock): Promise<WorkspaceStore> {
    const meta = await adapter.loadVaultMeta();
    if (!meta) throw new Error(tr('No data on this device.', 'No hay datos en este dispositivo.'));
    const mk =
      'passphrase' in how
        ? await unlockWithPassphrase(provider, meta, how.passphrase)
        : 'recoveryKey' in how
          ? await unlockWithRecoveryKey(provider, meta, how.recoveryKey)
          : how.masterKey;
    // Phase 9I: the generation this store belongs to (a workspace made before 9I gets one now, only if unchanged)
    const generation = await adapter.ensureGeneration(meta, newGeneration(provider));
    const revision = await adapter.loadRevision(); // before the rows (see loadRevision)
    const rows = await adapter.loadRows();
    const data = await decryptAll(provider, mk, meta.vaultId, rows);
    const store = new WorkspaceStore(adapter, provider, meta, mk, await adapter.getDeviceId(), data);
    store.generation = generation;
    store.revision = revision;
    store.unlockMethod = 'passphrase' in how ? 'passphrase' : 'recoveryKey' in how ? 'recovery_key' : 'device_key';
    return store;
  }

  /** Restore an encrypted backup file, replacing everything on this device. */
  static async restoreBackup(
    adapter: StorageAdapter,
    provider: CryptoProvider,
    fileText: string,
    secret: { passphrase: string } | { recoveryKey: string },
  ): Promise<WorkspaceStore> {
    const backup = parseBackup(fileText);
    const mk = 'passphrase' in secret ? await unlockWithPassphrase(provider, backup.vault, secret.passphrase) : await unlockWithRecoveryKey(provider, backup.vault, secret.recoveryKey);
    // Decrypt everything first: a damaged backup must never replace good data.
    const data = await decryptAll(provider, mk, backup.vault.vaultId, backup.rows).catch((e: unknown): never => {
      if (e instanceof SchemaTooNewError) throw e;
      // the passphrase was right, so what can't be read is the file itself
      throw new BackupFormatError(tr('Part of this backup is damaged, so it can’t be restored. Nothing was changed. Try another backup file.', 'Parte de esta copia de seguridad está dañada, así que no se puede restaurar. No se cambió nada. Prueba con otro archivo de copia de seguridad.'));
    });
    // Phase 9I: a new generation even when restoring the same workspace, so every tab still holding the old one is refused
    const generation = newGeneration(provider);
    const store = new WorkspaceStore(adapter, provider, backup.vault, mk, await adapter.getDeviceId(), data);
    store.generation = generation;
    store.unlockMethod = 'passphrase' in secret ? 'passphrase' : 'recovery_key';
    // a restore replaces everything: give it a new revision, so other tabs holding the old data can't write over it
    store.revision = store.newRevision();
    let rows = backup.rows;
    if (backup.schemaVersion < SCHEMA_VERSION) {
      const byKey = new Map(rows.map((r) => [`${r.table}/${r.id}`, r]));
      for (const r of await store.encryptAll(Date.now())) byKey.set(`${r.table}/${r.id}`, r);
      rows = [...byKey.values()];
    }
    // Phase 13A: everything that can fail comes first, and this is the only step that changes stored data. (The device
    // id, the revision and an older backup's upgrade used to follow it, so a restore could succeed and be reported as failed.)
    await adapter.replaceAll(backup.vault, rows, generation, store.revision);
    return store;
  }

  /** Inspect a backup without restoring it. */
  static inspectBackup(fileText: string): Pick<BackupFile, 'createdAt' | 'appPlatform' | 'schemaVersion'> & { rowCount: number; hasRecoveryKey: boolean } {
    const b = parseBackup(fileText);
    return { createdAt: b.createdAt, appPlatform: b.appPlatform, schemaVersion: b.schemaVersion, rowCount: b.rows.length, hasRecoveryKey: hasRecoveryKey(b.vault) };
  }

  lock(): void {
    this.mk.fill(0);
    this.locked = true;
    this.unlockMethod = 'created';
    this._data = emptyWorkspace(this._data.settings);
    this.undoStack = [];
    this.emit();
  }

  /** The id of the encrypted vault on this device (not secret). */
  get vaultId(): string {
    return this.meta.vaultId;
  }

  /**
   * A copy of the master key, for a platform to protect with a device-bound key
   * ("remember this device" on the web, Keychain/Keystore on mobile). The caller must zero it after use.
   * The master key is already in memory while unlocked; this does not create new key material.
   */
  copyMasterKey(): Uint8Array {
    this.assertOpen();
    return this.mk.slice();
  }

  get isLocked(): boolean {
    return this.locked;
  }

  /**
   * Phase 9E: resolves once every change already queued has finished (saved or failed). Lets an automatic lock wait for
   * a save that is under way instead of clearing the key in the middle of it. Never rejects.
   */
  whenSettled(): Promise<void> {
    return this.queue.then(() => undefined, () => undefined);
  }

  /**
   * Phase 9F: lock without ever clearing the key during a write.
   *  - No write or key operation was asked for: locks at once (synchronously), exactly like `lock()`.
   *  - Some were: no new one is taken from this moment (they fail with "Locked", nothing written). Phase 54: those asked
   *    for before it, running or waiting, finish in order, whether they succeed or fail, and the key is cleared straight after.
   *  - This store was invalidated (another workspace is stored now): the waiting ones fail too, nothing written.
   * Calling it again while waiting returns the same promise. Never rejects.
   */
  lockWhenSettled(): Promise<void> {
    if (this.locked) return Promise.resolve();
    if (this.closingDone) return this.closingDone;
    this.closing = true;
    if (this.pending === 0) {
      this.lock();
      return Promise.resolve();
    }
    // behind everything already asked for
    const done = this.queue.then(() => this.lock(), () => this.lock());
    this.queue = done.catch(() => undefined);
    this.closingDone = done;
    return done;
  }

  /** True from a save-safe lock request until the key is cleared (the UI keeps the workspace covered meanwhile). */
  get isClosing(): boolean {
    return this.closing && !this.locked;
  }

  // ─── reading ───

  get data(): WorkspaceData {
    return this._data;
  }

  /**
   * Phase 7B: the storage revision this copy of the data corresponds to: an opaque string (null before the first
   * guarded write), replaced by every saved change, undo and reload. Read-only; it grants nothing (a write still needs
   * `apply`). Ask Clarity compares it with an answer's `asOf.revision` to tell when the answer may be out of date.
   */
  get currentRevision(): string | null {
    return this.revision;
  }

  get vaultMeta(): VaultMeta {
    return this.meta;
  }

  /** The raw master key (mobile stores a copy in the Keychain/Keystore for biometric unlock). */
  exportMasterKey(): Uint8Array {
    this.assertOpen();
    return Uint8Array.from(this.mk);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  ctx(now: number, today: ISODate): Ctx {
    return { data: this._data, now, today, newId: makeIdFactory((n) => this.provider.randomBytes(n)) };
  }

  // ─── writing ───

  /**
   * Encrypt and persist a change atomically, then update memory. Serialized so writes never interleave.
   *
   * Phase 12B: a change waits for the ones before it, so data read when it was asked for can be old by its turn.
   *  - A function is worked out at its turn, from the data as it is then: two quick changes both count. The apps use this.
   *  - Ready-made ops were worked out before the wait: refused if anything at all changed meanwhile.
   *  - Either way, refused if newer data was loaded from storage meanwhile: the person decided on what was shown before.
   *    (Such a load also brings its revision, so the check in storage alone would let the change through.)
   */
  apply(change: Op[] | (() => Op[]), opts: ApplyOptions = {}): Promise<void> {
    const loads = this.loads;
    const data = this._data;
    return this.write(async () => {
      if (this.loads !== loads) throw new StaleDataError();
      if (typeof change === 'function') return this.applyNow(change(), opts);
      if (change.length && this._data !== data) throw new StaleDataError();
      return this.applyNow(change, opts);
    });
  }

  private async applyNow(ops: Op[], opts: ApplyOptions): Promise<void> {
    if (ops.length === 0) return;
    const now = opts.now ?? Date.now();
    const before = this._data;
    const after = applyOps(before, ops);
    const rows: EncryptedRow[] = [];
    const seen = new Set<string>();
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i]!;
      const id = op.t === 'put' ? op.value.id : op.id;
      const key = `${op.table}/${id}`;
      if (seen.has(key)) continue; // last op for a row wins
      seen.add(key);
      rows.push(op.t === 'put' ? await this.encrypt(op.table, id, op.value, now) : tombstone(op.table, id, this.meta.keyVersion, now, this.deviceId));
    }
    // Phase 4A.5.14: only if no other tab/window has written since this copy was loaded; otherwise nothing is
    // written, the latest data is loaded, and the caller is told (the change was decided against old data)
    const next = this.newRevision();
    if (!(await this.guarded(() => this.adapter.writeRowsIfRevision(rows, this.revision, next, this.identity)))) { // throws → memory unchanged
      await this.reloadNow();
      throw new StaleDataError();
    }
    this.revision = next;
    this._data = after;
    for (const fn of this.workspaceListeners) fn({ type: 'saved' }); // Phase 11B: the session tells other tabs
    if (opts.undoLabel) {
      this.undoStack.push({ label: opts.undoLabel, changes: rowChanges(before, after, ops), known: looseEnds(before) });
      if (this.undoStack.length > 20) this.undoStack.shift();
    } else if (!opts.own && this.canUndo) this.canUndo.covered = true;
    this.emit();
  }

  /**
   * Phase 9F: run one write or key operation after those already queued, never two at once. It is taken only if the store
   * is unlocked and no lock has been requested; from then until it settles it is counted, so a save-safe lock waits for it.
   */
  /** Phase 12B: changes asked for and not yet saved or refused, so the page can ask before a reload that would stop them. */
  get isSaving(): boolean {
    return this.writes > 0;
  }
  private writes = 0;
  private async write<T>(fn: () => Promise<T>): Promise<T> {
    this.writes++;
    try {
      return await this.serialize(fn);
    } finally {
      this.writes--;
    }
  }

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    if (this.locked || this.closing) return Promise.reject(new Error('Locked')); // refused at once, not after the queue
    this.pending++;
    const run = async () => {
      try {
        this.assertUnlocked();
        if (this.staleChange) throw new Error('Locked');
        return await fn();
      } finally {
        this.pending--;
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  get canUndo(): UndoEntry | null {
    return this.undoStack[this.undoStack.length - 1] ?? null;
  }

  /**
   * Undoes the newest change, or `entry` (what an Undo button was shown for) if that is still the newest; null
   * is a button whose change was already out of reach when it was shown, never "the newest". Phase 12B: worked
   * out at its turn, against the data as it is then. It puts back only what that change changed, so anything saved since
   * stays (`undoOps`); if it can't do that, it throws UndoError and changes nothing. The entry is used up only once saved.
   * Phase 54: without `entry` (Ctrl+Z) it means the person's newest change, whatever it was: refused when that one offers no
   * Undo, never the older one under it. Either way refused if a record would be left without the one it belongs to.
   */
  undo(entry?: UndoEntry | null): Promise<string | null> {
    return this.write(async () => {
      const last = this.canUndo;
      if (entry !== undefined && (!entry || entry !== last)) throw new UndoError(entry && this.undoStack.includes(entry) ? 'newer' : 'gone');
      if (!last) return null;
      if (entry === undefined && last.covered) throw new UndoError('covered');
      const ops = undoOps(this._data, last.changes);
      if (!ops) throw new UndoError('edited');
      if (leavesLooseEnds(this._data, ops, last.known)) throw new UndoError('needed');
      await this.applyNow(ops, { own: true });
      this.undoStack = this.undoStack.filter((e) => e !== last);
      if (last.covered && this.canUndo) this.canUndo.covered = true; // what covered it is newer than the one under it too
      return last.label;
    });
  }

  // ─── keys ───

  // Phase 9F: the key operations below use the master key across awaits, so they run in the write queue like `apply`
  // (a save-safe lock waits for them; none starts once a lock is requested).
  changePassphrase(current: string, next: string, now = Date.now()): Promise<void> {
    return this.serialize(async () => {
      await unlockWithPassphrase(this.provider, this.meta, current); // re-verify
      const meta = await changePassphrase(this.provider, this.meta, this.mk, next, now);
      await this.saveKeySlots(this.identity, meta);
    });
  }

  /**
   * Phase 8B: true only in a session this store unlocked with the recovery key (unlock or restore), and only until a
   * new passphrase is set. Remembered-device and biometric unlocks, passphrase unlocks and new workspaces are false.
   */
  get unlockedWithRecoveryKey(): boolean {
    return !this.locked && this.unlockMethod === 'recovery_key';
  }

  /**
   * Phase 8B: someone who forgot the passphrase and unlocked with the recovery key sets a new passphrase.
   *  - Only in a session unlocked with the recovery key (`unlockedWithRecoveryKey`), never from a UI flag alone.
   *  - The recovery key is entered again and checked the same way unlocking checks it (it must unwrap this vault's
   *    master key, the one this session holds), against the key slots as stored now (another tab may have changed them).
   *  - The new passphrase must pass the same policy as everywhere else.
   *  - The master key is re-wrapped into a new passphrase slot (`changePassphrase`); records are never re-encrypted and
   *    the recovery slot is kept. One write of the vault meta (one row): before it the old passphrase works, after it
   *    only the new one does; if it fails, nothing changed.
   */
  resetPassphraseWithRecoveryKey(recoveryKey: string, next: string, now = Date.now()): Promise<void> {
    return this.serialize(() => this.resetPassphraseNow(recoveryKey, next, now));
  }

  private async resetPassphraseNow(recoveryKey: string, next: string, now: number): Promise<void> {
    if (this.unlockMethod !== 'recovery_key') throw new RecoveryResetNotAllowedError();
    const policy = checkPassphrase(next);
    if (!policy.ok) throw new PassphrasePolicyError(policy.message);
    const stored = (await this.adapter.loadVaultMeta()) ?? this.meta;
    if (stored.vaultId !== this.meta.vaultId) throw new Error(tr('This data was replaced on this device. Lock Clarity and unlock again.', 'Estos datos se reemplazaron en este dispositivo. Bloquea Clarity y desbloquéalo de nuevo.'));
    const mk = await unlockWithRecoveryKey(this.provider, stored, recoveryKey); // WrongSecretError if it doesn't match
    try {
      if (mk.length !== this.mk.length || mk.some((b, i) => b !== this.mk[i])) throw new Error(tr('That recovery key belongs to different data. Nothing was changed.', 'Esa clave de recuperación pertenece a otros datos. No se cambió nada.'));
      const meta = await changePassphrase(this.provider, stored, this.mk, next, now);
      // Phase 9I: compare-and-write against the slots as read above (8B: the stored ones), in this same generation
      await this.saveKeySlots({ meta: stored, generation: this.generation }, meta); // throws → nothing changed
      this.unlockMethod = 'passphrase'; // the user now knows the passphrase; the recovery-only path closes
    } finally {
      mk.fill(0);
    }
  }

  async verifyPassphrase(pass: string): Promise<boolean> {
    try {
      await unlockWithPassphrase(this.provider, this.meta, pass);
      return true;
    } catch {
      return false;
    }
  }

  regenerateRecoveryKey(now = Date.now()): Promise<string> {
    return this.serialize(async () => {
      const r = await regenerateRecoveryKey(this.provider, this.meta, this.mk, now);
      await this.saveKeySlots(this.identity, r.meta);
      return r.recoveryKey;
    });
  }

  removeRecoveryKey(now = Date.now()): Promise<void> {
    return this.serialize(async () => {
      const meta = removeRecoveryKey(this.meta, now);
      await this.saveKeySlots(this.identity, meta);
    });
  }

  get hasRecoveryKey(): boolean {
    return hasRecoveryKey(this.meta);
  }

  // ─── backup ───

  /** Makes a backup and records it at once. Phase 11C: neither app uses this any more (see `makeBackupFile`), only tests. */
  exportBackup(platform: BackupFile['appPlatform'], now = Date.now()): Promise<string> {
    // one queued operation: reading the rows and recording the backup date (an inner `apply` here would wait on itself)
    return this.serialize(async () => {
      const rows = await this.adapter.loadRows();
      const text = serializeBackup(makeBackup(this.meta, rows, SCHEMA_VERSION, now, platform));
      await this.applyNow([{ t: 'put', table: 'settings', value: { ...this._data.settings, lastBackupAt: now, txSinceBackup: 0, updatedAt: now } }], { now, own: true });
      return text;
    });
  }

  /**
   * Phase 11B: makes an encrypted backup of what storage holds now (also when another tab saved last) and records
   * nothing: a web page can't see whether the file was kept. `confirmBackup` records it once the person has the file.
   * Every record is opened first, so an unreadable or newer-format workspace is an error here, not at restore.
   */
  makeBackupFile(platform: BackupFile['appPlatform'], now = Date.now()): Promise<{ text: string; receipt: BackupReceipt }> {
    return this.serialize(async () => {
      await this.assertSameWorkspace(); // these key slots with another workspace's rows could never be restored
      const rows = await this.adapter.loadRows();
      await this.assertSameWorkspace();
      const { settings } = await decryptAll(this.provider, this.mk, this.meta.vaultId, rows);
      return { text: serializeBackup(makeBackup(this.meta, rows, SCHEMA_VERSION, now, platform)), receipt: { madeAt: now, changes: settings.txSinceBackup } };
    });
  }

  /** Phase 11B: the person has the file: record its date. Never replaces a newer backup's date. */
  confirmBackup(receipt: BackupReceipt, now = Date.now()): Promise<void> {
    return this.serialize(async () => {
      for (let tries = 1; ; tries++) {
        const s = this._data.settings;
        if (s.lastBackupAt !== null && s.lastBackupAt >= receipt.madeAt && s.lastBackupAt <= now) return; // a date in the future (clock set back) is not a newer backup
        try {
          return await this.applyNow([{ t: 'put', table: 'settings', value: { ...s, lastBackupAt: receipt.madeAt, txSinceBackup: Math.max(0, s.txSinceBackup - receipt.changes), updatedAt: now } }], { now, own: true });
        } catch (e) {
          if (!(e instanceof StaleDataError) || tries === 3) throw e; // another tab saved: decided again on the data just loaded
        }
      }
    });
  }

  /**
   * Phase 9F: waits for a write already running (none may start once the wipe begins), then deletes and locks.
   * Phase 9K: the delete is conditional, in one storage transaction: only if storage still holds this store's workspace
   * (vault id and generation). Otherwise nothing is changed, WorkspaceChangedError is thrown and the store invalidates
   * itself (save-safe lock), so a stale tab can never delete a workspace restored or created elsewhere. Repeated calls
   * while one is running share it.
   */
  wipe(): Promise<void> {
    if (this.wiping) return this.wiping;
    const run = async () => {
      const wasClosing = this.closing;
      this.closing = true;
      await this.whenSettled();
      try {
        await this.adapter.wipeIf({ vaultId: this.meta.vaultId, generation: this.generation });
      } catch (e) {
        this.closing = wasClosing; // nothing deleted: the store stays as it was
        if (e instanceof WorkspaceChangedError) this.invalidate(e.change);
        throw e;
      }
      this.lock();
    };
    this.wiping = run().finally(() => { this.wiping = null; });
    return this.wiping;
  }

  /** Phase 4A.5.14: load the latest data from storage (e.g. after another tab changed it). Clears the undo history. */
  reload(): Promise<void> {
    return this.serialize(async () => { await this.reloadNow(); });
  }

  /**
   * Phase 11B: show what another tab saved. `mayReplace` is asked in the same step that would replace the data; when it
   * says no (a form is open that was filled from the old data), the old copy and its revision stay, so a save from that
   * form is still refused. Nothing is written and the write checks are unchanged. Clears the undo history if it loads.
   */
  refreshIfChanged(mayReplace: () => boolean): Promise<'current' | 'refreshed' | 'held'> {
    return this.serialize(async () => {
      if ((await this.adapter.loadRevision()) === this.revision) return 'current';
      if (!mayReplace()) return 'held';
      return (await this.reloadNow(mayReplace)) ? 'refreshed' : 'held';
    });
  }

  // ─── internals ───

  private async reloadNow(mayReplace: () => boolean = () => true): Promise<boolean> {
    this.assertUnlocked();
    await this.assertSameWorkspace(); // Phase 9I: never load another workspace's rows, or an empty one after a delete
    const revision = await this.adapter.loadRevision(); // before the rows (see loadRevision)
    const rows = await this.adapter.loadRows();
    await this.assertSameWorkspace(); // and still the same after reading them
    const data = await decryptAll(this.provider, this.mk, this.meta.vaultId, rows);
    if (!mayReplace()) return false;
    this._data = data;
    this.loads++;
    this.revision = revision;
    this.undoStack = [];
    this.emit();
    return true;
  }

  // ─── Phase 9I: workspace identity ───

  /** What this store proves it belongs to on every write (see WorkspaceIdentity). */
  private get identity(): WorkspaceIdentity {
    return { meta: this.meta, generation: this.generation };
  }

  /** Events for the session: invalidation (lock and explain) and key-slot changes (tell other tabs). */
  onWorkspaceEvent(fn: (e: WorkspaceEvent) => void): () => void {
    this.workspaceListeners.add(fn);
    return () => this.workspaceListeners.delete(fn);
  }

  /** Which workspace and key slots this store holds (for cross-tab messages; no secrets). */
  get workspaceRef(): WorkspaceRef {
    return { vaultId: this.meta.vaultId, generation: this.generation, slots: slotsFingerprint(this.meta) };
  }

  /** Why this store was invalidated, if it was. */
  get invalidatedBy(): WorkspaceChange | null {
    return this.staleChange;
  }

  /**
   * Phase 9I: check storage still holds this store's workspace (e.g. when the tab becomes visible again, or on a message
   * from another tab). Queued like a write, so it never sees this store's own write half done. On a mismatch the store
   * invalidates itself (save-safe lock). Returns the change found, or null. Never rejects.
   */
  revalidate(): Promise<WorkspaceChange | null> {
    if (this.locked || this.closing) return Promise.resolve(this.staleChange);
    return this.serialize(async () => {
      const change = await this.storedChange();
      if (change) this.invalidate(change);
      return change;
    }).catch((e: unknown) => (e instanceof WorkspaceChangedError ? e.change : this.staleChange)); // e.g. refused because a queued save already found it
  }

  /**
   * Phase 9I: another tab or window changed the workspace. Refuse everything from now on, lock save-safely (the running
   * operation, if any, settles first; nothing waits on itself), and tell the session once.
   */
  private invalidate(change: WorkspaceChange): void {
    if (this.locked || this.staleChange) return;
    this.staleChange = change;
    void this.lockWhenSettled();
    for (const fn of this.workspaceListeners) fn({ type: 'invalidated', change });
  }

  private async storedChange(): Promise<WorkspaceChange | null> {
    try {
      return workspaceChange(await this.adapter.loadVaultMeta(), await this.adapter.loadGeneration(), this.identity);
    } catch (e) {
      if (e instanceof WorkspaceChangedError) return e.change; // e.g. the database was deleted by another tab
      throw e;
    }
  }

  private async assertSameWorkspace(): Promise<void> {
    const change = await this.storedChange();
    if (change) {
      this.invalidate(change);
      throw new WorkspaceChangedError(change);
    }
  }

  /** Run a guarded storage write; a WorkspaceChangedError invalidates this store and is passed on. */
  private async guarded<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof WorkspaceChangedError) this.invalidate(e.change);
      throw e;
    }
  }

  /** Every key-slot write: compare-and-write against `expected` (Phase 9I), then adopt the new slots. */
  private async saveKeySlots(expected: WorkspaceIdentity, next: VaultMeta): Promise<void> {
    const before = { vaultId: expected.meta.vaultId, generation: expected.generation, slots: slotsFingerprint(expected.meta) };
    await this.guarded(() => this.adapter.saveVaultMetaIf(expected, next));
    this.meta = next;
    for (const fn of this.workspaceListeners) fn({ type: 'key-slots-changed', before });
  }

  private newRevision(): string {
    return Array.from(this.provider.randomBytes(12), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private assertUnlocked() {
    if (this.locked) throw new Error('Locked');
  }

  /** Phase 9F: unlocked and no lock requested (for starting an operation or handing out the key). */
  private assertOpen() {
    if (this.locked || this.closing) throw new Error('Locked');
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  private encrypt(table: TableName | typeof META_TABLE, id: string, value: unknown, now: number) {
    return encryptRecord(this.provider, this.mk, this.meta.vaultId, { table, id, value, keyVersion: this.meta.keyVersion, updatedAt: now, deviceId: this.deviceId });
  }

  private encryptSchema(now: number) {
    return this.encrypt(META_TABLE, SCHEMA_ID, { schemaVersion: SCHEMA_VERSION }, now);
  }

  /** The whole (migrated) workspace encrypted again, e.g. after a schema upgrade. */
  private async encryptAll(now: number): Promise<EncryptedRow[]> {
    const rows: EncryptedRow[] = [await this.encryptSchema(now)];
    for (const t of TABLES) {
      const list = t === 'settings' ? [this._data.settings] : (this._data[t] as { id: string }[]);
      for (const v of list) rows.push(await this.encrypt(t, v.id, v, now));
    }
    return rows;
  }
}

async function decryptAll(p: CryptoProvider, mk: Uint8Array, vaultId: string, rows: EncryptedRow[]): Promise<WorkspaceData> {
  const raw: Record<string, unknown[]> = {};
  let settings: unknown = null;
  let schemaVersion = 0;
  for (const r of rows) {
    if (r.deleted) continue;
    const v = await decryptRecord(p, mk, vaultId, r);
    if (r.table === META_TABLE) {
      if (r.id === SCHEMA_ID) schemaVersion = (v as { schemaVersion: number }).schemaVersion;
      continue;
    }
    if (r.table === 'settings') settings = v;
    else (raw[r.table] ??= []).push(v);
  }
  const byCreated = (a: unknown, b: unknown) => {
    const x = a as { createdAt?: number; id: string };
    const y = b as { createdAt?: number; id: string };
    return (x.createdAt ?? 0) - (y.createdAt ?? 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  };
  const shaped = {
    ...Object.fromEntries(TABLES.filter((t) => t !== 'settings').map((t) => [t, (raw[t] ?? []).sort(byCreated)])),
    settings: settings ?? defaultSettings(Date.now()),
  };
  return migrate(shaped, schemaVersion);
}
