import { tr } from '@clarity/shared';
import type { EncryptedRow, VaultMeta } from '@clarity/security';

/**
 * Phase 9I: what an open store proves it still belongs to, checked atomically with every write it makes:
 *  - `meta`: the exact vault record (key slots) this store last read or wrote. Any change elsewhere (passphrase,
 *    recovery key, restore, delete) makes it differ.
 *  - `generation`: a random value stored beside the vault record, new for every created or restored workspace and gone
 *    after Delete data. It is never part of a backup, so restoring the same backup again still gives a new one.
 */
export interface WorkspaceIdentity {
  meta: VaultMeta;
  generation: string;
}

/**
 * Phase 9K: which workspace a delete is meant for: the vault id and generation the deleting store (or lock screen) loaded.
 * `generation: null` is a workspace stored before Phase 9I that was never unlocked since.
 */
export interface WipeExpectation {
  vaultId: string;
  generation: string | null;
}

/** Phase 9K: compare what is stored with what a delete expects. Returns null when the delete may go ahead. */
export function wipeMismatch(stored: VaultMeta | null, storedGeneration: string | null, expected: WipeExpectation): WorkspaceChange | null {
  if (!stored) return 'deleted';
  return stored.vaultId === expected.vaultId && storedGeneration === expected.generation ? null : 'replaced';
}

/**
 * Phase 9K: the identity of the workspace stored right now, for a screen that shows it without unlocking (the lock
 * screen), so that its erase can later be made conditional on it. Null when there is no workspace.
 */
export async function storedWipeExpectation(adapter: Pick<StorageAdapter, 'loadVaultMeta' | 'loadGeneration'>): Promise<WipeExpectation | null> {
  // read the generation before and after the vault record: every create, restore and delete changes it, so equal reads
  // mean the record belongs to that generation (no restore or re-create committed in between); otherwise read again
  for (;;) {
    const before = await adapter.loadGeneration();
    const meta = await adapter.loadVaultMeta();
    const after = await adapter.loadGeneration();
    if (before === after) return meta ? { vaultId: meta.vaultId, generation: after } : null;
  }
}

/** Why a guarded write was refused: the workspace was deleted, replaced (restore or new workspace), or its key slots changed. */
export type WorkspaceChange = 'deleted' | 'replaced' | 'changed';

/** Phase 9I: a guarded write found the workspace changed by another tab or window. Nothing was written. */
export class WorkspaceChangedError extends Error {
  constructor(readonly change: WorkspaceChange) {
    super(tr('Clarity was changed in another tab or window, so nothing was saved here. Unlock again to continue.', 'Clarity se modificó en otra pestaña o ventana, así que aquí no se guardó nada. Desbloquea de nuevo para continuar.'));
    this.name = 'WorkspaceChangedError';
  }
}

/** Key-order-independent JSON, for comparing stored records exactly. */
export function canonicalJSON(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * Phase 9I: a short, non-secret fingerprint of a vault record, so another tab can tell whether a "key slots changed"
 * message is about the slots it holds. Not a security check (storage comparisons are); FNV-1a over canonical JSON.
 */
export function slotsFingerprint(meta: VaultMeta): string {
  const text = canonicalJSON(meta);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/**
 * Phase 9I: compare a stored vault record and generation with what a store expects (used inside each adapter's
 * transaction). Returns null when they match.
 */
export function workspaceChange(stored: VaultMeta | null, storedGeneration: string | null, expected: WorkspaceIdentity): WorkspaceChange | null {
  if (!stored) return 'deleted';
  if (stored.vaultId !== expected.meta.vaultId || storedGeneration !== expected.generation) return 'replaced';
  return canonicalJSON(stored) === canonicalJSON(expected.meta) ? null : 'changed';
}

/**
 * Persistence for one workspace. Implemented per platform:
 *  - web:    IndexedDB (Dexie)
 *  - mobile: expo-sqlite
 *  - tests / demo mode: MemoryAdapter
 * Only encrypted rows and the vault metadata (wrapped keys) are ever stored.
 */
export interface StorageAdapter {
  loadVaultMeta(): Promise<VaultMeta | null>;
  /** Unguarded write of the vault record: adapter internals and tests only. The store uses the guarded calls below. */
  saveVaultMeta(meta: VaultMeta): Promise<void>;
  /** Phase 9I: the stored workspace generation (null: none, e.g. a workspace made before Phase 9I, or no workspace). */
  loadGeneration(): Promise<string | null>;
  /**
   * Phase 9I: start a new workspace: in ONE transaction, refuse if a vault record exists; otherwise store the vault
   * record and `generation` and clear any revision. Phase 9K: in the same transaction, also remove encrypted records and
   * a generation left by an interrupted delete of an older version (with no vault record they can never be decrypted).
   */
  createWorkspace(meta: VaultMeta, generation: string): Promise<void>;
  /**
   * Phase 9I: for a workspace made before Phase 9I (no generation yet): in ONE transaction, if the stored vault record
   * is exactly `meta` and has no generation, store `fresh`; return the stored generation. Throws WorkspaceChangedError
   * if the vault record is gone or differs.
   */
  ensureGeneration(meta: VaultMeta, fresh: string): Promise<string>;
  /**
   * Phase 9I: compare-and-write of the key slots. In ONE transaction: if the stored workspace is exactly `expected`
   * (vault record and generation), store `next` as the vault record; otherwise write nothing and throw
   * WorkspaceChangedError.
   */
  saveVaultMetaIf(expected: WorkspaceIdentity, next: VaultMeta): Promise<void>;
  loadRows(): Promise<EncryptedRow[]>;
  /** Must be atomic: either every row is written or none is. */
  writeRows(rows: EncryptedRow[]): Promise<void>;
  /**
   * Phase 4A.5.14: the workspace revision: an opaque value replaced on every guarded write (null if none yet).
   * Read it BEFORE the rows, so a write by another tab in between makes this copy's revision stale (never the reverse).
   */
  loadRevision(): Promise<string | null>;
  /**
   * Phase 4A.5.14: optimistic concurrency between tabs/windows sharing the same storage. In ONE atomic storage
   * transaction: if the stored revision is still `expected`, write every row and store `next`, and return true;
   * otherwise write nothing and return false (another tab changed the workspace since this copy was loaded).
   * Phase 9I: in the same transaction, first check that the stored workspace is still exactly `workspace`; if not,
   * write nothing and throw WorkspaceChangedError (deleted, replaced, or key slots changed).
   */
  writeRowsIfRevision(rows: EncryptedRow[], expected: string | null, next: string, workspace: WorkspaceIdentity): Promise<boolean>;
  /** Atomically replace vault metadata and all rows (backup restore), with a new workspace `generation` (Phase 9I). */
  /** Phase 13A: the new revision is stored in the same step, so nothing after it can make a finished restore look failed. */
  replaceAll(meta: VaultMeta, rows: EncryptedRow[], generation: string, revision: string): Promise<void>;
  /**
   * Phase 9K: delete the workspace only if it is still `expected`. In ONE transaction: if the stored vault id and
   * generation match, destroy the key slots and remove the vault record, generation, revision and every encrypted record;
   * otherwise change nothing and throw WorkspaceChangedError. This commit IS the deletion (logical deletion); a platform
   * may afterwards remove files only where nothing else can create a workspace in between (see docs/security.md).
   */
  wipeIf(expected: WipeExpectation): Promise<void>;
  getDeviceId(): Promise<string>;
}

export class MemoryAdapter implements StorageAdapter {
  meta: VaultMeta | null = null;
  rows = new Map<string, EncryptedRow>();
  revision: string | null = null;
  generation: string | null = null;
  failNextWrite = false;
  constructor(private deviceId = 'memory') {}
  async loadVaultMeta() {
    return this.meta ? structuredCloneJSON(this.meta) : null;
  }
  async saveVaultMeta(meta: VaultMeta) {
    this.meta = structuredCloneJSON(meta);
  }
  async loadRows() {
    return [...this.rows.values()].map(structuredCloneJSON);
  }
  async writeRows(rows: EncryptedRow[]) {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('Simulated write failure');
    }
    for (const r of rows) this.rows.set(`${r.table}/${r.id}`, structuredCloneJSON(r));
  }
  async loadRevision() {
    return this.revision;
  }
  // Phase 9I: each check below and the write it guards start in the same synchronous step (no await in between), which
  // is what "one transaction" means for in-memory storage.
  async loadGeneration() {
    return this.generation;
  }
  async createWorkspace(meta: VaultMeta, generation: string) {
    if (this.meta) throw new Error(tr('A workspace already exists on this device.', 'Ya hay un espacio de trabajo en este dispositivo.'));
    this.rows.clear(); // Phase 9K: records left by an interrupted older delete (no vault record: undecryptable)
    this.revision = null;
    this.generation = generation;
    await this.saveVaultMeta(meta);
  }
  async ensureGeneration(meta: VaultMeta, fresh: string) {
    if (!this.meta || canonicalJSON(this.meta) !== canonicalJSON(meta)) throw new WorkspaceChangedError(this.meta ? 'changed' : 'deleted');
    this.generation ??= fresh;
    return this.generation;
  }
  async saveVaultMetaIf(expected: WorkspaceIdentity, next: VaultMeta) {
    const change = workspaceChange(this.meta, this.generation, expected);
    if (change) throw new WorkspaceChangedError(change);
    await this.saveVaultMeta(next);
  }
  async writeRowsIfRevision(rows: EncryptedRow[], expected: string | null, next: string, workspace: WorkspaceIdentity) {
    const change = workspaceChange(this.meta, this.generation, workspace);
    if (change) throw new WorkspaceChangedError(change);
    if (this.revision !== expected) return false;
    await this.writeRows(rows);
    this.revision = next;
    return true;
  }
  async replaceAll(meta: VaultMeta, rows: EncryptedRow[], generation: string, revision: string) {
    this.revision = revision;
    this.generation = generation;
    this.meta = structuredCloneJSON(meta);
    this.rows = new Map(rows.map((r) => [`${r.table}/${r.id}`, structuredCloneJSON(r)]));
  }
  async wipeIf(expected: WipeExpectation) {
    const change = wipeMismatch(this.meta, this.generation, expected);
    if (change) throw new WorkspaceChangedError(change);
    this.meta = null;
    this.revision = null;
    this.generation = null;
    this.rows.clear();
  }
  async getDeviceId() {
    return this.deviceId;
  }
}

function structuredCloneJSON<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
