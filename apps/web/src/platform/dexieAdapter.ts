import { tr } from '@clarity/shared';
import Dexie, { type Table } from 'dexie';
import { canonicalJSON, WorkspaceChangedError, wipeMismatch, workspaceChange, type StorageAdapter, type WipeExpectation, type WorkspaceChange, type WorkspaceIdentity } from '@clarity/data';
import type { EncryptedRow, VaultMeta } from '@clarity/security';
import { toBase64 } from '@clarity/security';

interface MetaRow {
  key: string;
  value: unknown;
}

class ClarityDB extends Dexie {
  meta!: Table<MetaRow, string>;
  rows!: Table<EncryptedRow, [string, string]>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      meta: 'key',
      // Only table/id are indexed. No financial value is ever stored in plaintext.
      rows: '[table+id]',
    });
  }
}

export const DB_NAME = 'clarity';

/** IndexedDB storage. Every write is one Dexie transaction, so it is atomic. */
export class DexieAdapter implements StorageAdapter {
  private db: ClarityDB;
  /**
   * Phase 9I: set when another tab deletes (or upgrades) this database. Dexie's own handler closes the connection but
   * reopens it on the next call, which would silently recreate an empty database; this adapter instead refuses every
   * later call. A new session makes a new adapter.
   */
  private gone: WorkspaceChange | null = null;
  constructor(private name = DB_NAME) {
    this.db = this.connect();
  }

  private connect(): ClarityDB {
    const db = new ClarityDB(this.name);
    db.on('versionchange', (ev) => {
      this.gone = ev.newVersion ? 'changed' : 'deleted';
      db.close({ disableAutoOpen: true });
    });
    return db;
  }

  /** Phase 9I: true once another tab deleted or upgraded the database (this adapter is then unusable). */
  get closedByOtherTab(): boolean {
    return this.gone !== null;
  }

  private check(): void {
    if (this.gone) throw new WorkspaceChangedError(this.gone);
  }

  async loadVaultMeta(): Promise<VaultMeta | null> {
    this.check();
    const r = await this.db.meta.get('vault');
    return (r?.value as VaultMeta | undefined) ?? null;
  }

  async saveVaultMeta(meta: VaultMeta): Promise<void> {
    this.check();
    await this.db.meta.put({ key: 'vault', value: meta });
  }

  async loadGeneration(): Promise<string | null> {
    this.check();
    return ((await this.db.meta.get('generation'))?.value as string | undefined) ?? null;
  }

  async createWorkspace(meta: VaultMeta, generation: string): Promise<void> {
    this.check();
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      if (await this.db.meta.get('vault')) throw new Error(tr('A workspace already exists on this device.', 'Ya existe un espacio de trabajo en este dispositivo.'));
      // Phase 9K: records (and a generation) left by an interrupted delete of an older version: with no vault record they
      // can never be decrypted, and would make the new workspace fail to open
      await this.db.rows.clear();
      await this.db.meta.delete('revision');
      await this.db.meta.put({ key: 'generation', value: generation });
      await this.db.meta.put({ key: 'vault', value: meta });
    });
  }

  async ensureGeneration(meta: VaultMeta, fresh: string): Promise<string> {
    this.check();
    return this.db.transaction('rw', this.db.meta, async () => {
      const stored = ((await this.db.meta.get('vault'))?.value as VaultMeta | undefined) ?? null;
      if (!stored || canonicalJSON(stored) !== canonicalJSON(meta)) throw new WorkspaceChangedError(stored ? 'changed' : 'deleted');
      const gen = ((await this.db.meta.get('generation'))?.value as string | undefined) ?? null;
      if (gen) return gen;
      await this.db.meta.put({ key: 'generation', value: fresh });
      return fresh;
    });
  }

  /** Phase 9I: the workspace check, inside the caller's read-write transaction (throws → the transaction aborts). */
  private async assertWorkspace(expected: WorkspaceIdentity): Promise<void> {
    const stored = ((await this.db.meta.get('vault'))?.value as VaultMeta | undefined) ?? null;
    const gen = ((await this.db.meta.get('generation'))?.value as string | undefined) ?? null;
    const change = workspaceChange(stored, gen, expected);
    if (change) throw new WorkspaceChangedError(change);
  }

  async saveVaultMetaIf(expected: WorkspaceIdentity, next: VaultMeta): Promise<void> {
    this.check();
    await this.db.transaction('rw', this.db.meta, async () => {
      await this.assertWorkspace(expected);
      await this.db.meta.put({ key: 'vault', value: next });
    });
  }

  async loadRows(): Promise<EncryptedRow[]> {
    this.check();
    return this.db.rows.toArray();
  }

  async writeRows(rows: EncryptedRow[]): Promise<void> {
    this.check();
    await this.db.transaction('rw', this.db.rows, async () => {
      await this.db.rows.bulkPut(rows);
    });
  }

  async loadRevision(): Promise<string | null> {
    this.check();
    return ((await this.db.meta.get('revision'))?.value as string | undefined) ?? null;
  }

  /**
   * Phase 4A.5.14: compare-and-write in one IndexedDB read-write transaction over the rows and meta stores. IndexedDB
   * runs read-write transactions on the same stores one at a time, also across tabs, so two tabs can't both pass the
   * check with the same revision.
   */
  async writeRowsIfRevision(rows: EncryptedRow[], expected: string | null, next: string, workspace: WorkspaceIdentity): Promise<boolean> {
    this.check();
    return this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      await this.assertWorkspace(workspace); // Phase 9I: same workspace, same generation, same key slots
      const current = ((await this.db.meta.get('revision'))?.value as string | undefined) ?? null;
      if (current !== expected) return false;
      if (rows.length) await this.db.rows.bulkPut(rows);
      await this.db.meta.put({ key: 'revision', value: next });
      return true;
    });
  }

  async replaceAll(meta: VaultMeta, rows: EncryptedRow[], generation: string, revision: string): Promise<void> {
    this.check();
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      await this.db.meta.put({ key: 'revision', value: revision });
      await this.db.meta.put({ key: 'generation', value: generation });
      await this.db.rows.clear();
      await this.db.rows.bulkPut(rows);
      await this.db.meta.put({ key: 'vault', value: meta });
    });
  }

  /**
   * Phase 9K: conditional delete in ONE read-write transaction over both stores: check the stored vault id and generation;
   * if they match, overwrite the wrapped keys, then remove the vault record, generation, revision and every record. If
   * not (another tab restored, deleted or recreated the workspace), throw and change nothing (the transaction aborts).
   * There is deliberately no Dexie.delete() afterwards: deleting the database can't be made conditional, so a workspace
   * restored or created by another tab in between would be lost (Phase 9J). The emptied database stays.
   */
  async wipeIf(expected: WipeExpectation): Promise<void> {
    this.check();
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      const meta = ((await this.db.meta.get('vault'))?.value as VaultMeta | undefined) ?? null;
      const gen = ((await this.db.meta.get('generation'))?.value as string | undefined) ?? null;
      const change = wipeMismatch(meta, gen, expected);
      if (change) throw new WorkspaceChangedError(change);
      const junk = toBase64(crypto.getRandomValues(new Uint8Array(48)));
      await this.db.meta.put({ key: 'vault', value: { ...meta!, slots: meta!.slots.map((s) => ({ ...s, wrappedKey: junk, salt: junk, iv: junk })) } });
      await this.db.meta.clear(); // vault record, generation, revision and device id
      await this.db.rows.clear();
    });
  }

  async getDeviceId(): Promise<string> {
    this.check();
    const r = await this.db.meta.get('device');
    if (r) return r.value as string;
    const id = `web_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    await this.db.meta.put({ key: 'device', value: id });
    return id;
  }
}
