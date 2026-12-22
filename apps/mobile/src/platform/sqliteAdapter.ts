import { tr } from '@clarity/shared';
import * as SQLite from 'expo-sqlite';
import { canonicalJSON, WorkspaceChangedError, wipeMismatch, workspaceChange, type StorageAdapter, type WipeExpectation, type WorkspaceIdentity } from '@clarity/data';
import { toBase64, type EncryptedRow, type VaultMeta } from '@clarity/security';
import * as ExpoCrypto from 'expo-crypto';

export const DB_NAME = 'clarity.db';

interface RowRecord {
  table_name: string;
  id: string;
  key_version: number;
  iv: string;
  ct: string;
  updated_at: number;
  device_id: string;
  deleted: number;
}

/**
 * SQLite storage. Only table/id and ciphertext are stored — never plaintext financial values.
 * Writes run in an exclusive transaction, so they are atomic.
 */
export class SQLiteAdapter implements StorageAdapter {
  private db: SQLite.SQLiteDatabase | null = null;
  constructor(private name = DB_NAME) {}

  private async open(): Promise<SQLite.SQLiteDatabase> {
    if (this.db) return this.db;
    const db = await SQLite.openDatabaseAsync(this.name);
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rows (
        table_name TEXT NOT NULL, id TEXT NOT NULL, key_version INTEGER NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL,
        updated_at INTEGER NOT NULL, device_id TEXT NOT NULL, deleted INTEGER NOT NULL, PRIMARY KEY (table_name, id)
      );
    `);
    this.db = db;
    return db;
  }

  async loadVaultMeta(): Promise<VaultMeta | null> {
    const db = await this.open();
    const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'vault');
    return r ? (JSON.parse(r.value) as VaultMeta) : null;
  }

  async saveVaultMeta(meta: VaultMeta): Promise<void> {
    const db = await this.open();
    await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'vault', JSON.stringify(meta));
  }

  async loadGeneration(): Promise<string | null> {
    const db = await this.open();
    return (await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'generation'))?.value ?? null;
  }

  /** Phase 9I: start a new workspace in one transaction; refused if a vault record exists. */
  async createWorkspace(meta: VaultMeta, generation: string): Promise<void> {
    const db = await this.open();
    await db.withExclusiveTransactionAsync(async (txn) => {
      if (await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'vault')) throw new Error(tr('A workspace already exists on this device.', 'Ya existe un espacio de trabajo en este dispositivo.'));
      await txn.runAsync('DELETE FROM rows'); // Phase 9K: records left by an interrupted older delete (undecryptable)
      await txn.runAsync("DELETE FROM meta WHERE key = 'revision'");
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'generation', generation);
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'vault', JSON.stringify(meta));
    });
  }

  async ensureGeneration(meta: VaultMeta, fresh: string): Promise<string> {
    const db = await this.open();
    let gen = fresh;
    await db.withExclusiveTransactionAsync(async (txn) => {
      const v = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'vault');
      if (!v || canonicalJSON(JSON.parse(v.value)) !== canonicalJSON(meta)) throw new WorkspaceChangedError(v ? 'changed' : 'deleted');
      const g = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'generation');
      if (g) gen = g.value;
      else await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'generation', fresh);
    });
    return gen;
  }

  /** Phase 9I: the workspace check inside the caller's exclusive transaction (throws → it rolls back). */
  private async assertWorkspace(txn: SQLite.SQLiteDatabase, expected: WorkspaceIdentity): Promise<void> {
    const v = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'vault');
    const g = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'generation');
    const change = workspaceChange(v ? (JSON.parse(v.value) as VaultMeta) : null, g?.value ?? null, expected);
    if (change) throw new WorkspaceChangedError(change);
  }

  async saveVaultMetaIf(expected: WorkspaceIdentity, next: VaultMeta): Promise<void> {
    const db = await this.open();
    await db.withExclusiveTransactionAsync(async (txn) => {
      await this.assertWorkspace(txn, expected);
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'vault', JSON.stringify(next));
    });
  }

  async loadRows(): Promise<EncryptedRow[]> {
    const db = await this.open();
    const rows = await db.getAllAsync<RowRecord>('SELECT * FROM rows');
    return rows.map((r) => ({ table: r.table_name, id: r.id, keyVersion: r.key_version, iv: r.iv, ct: r.ct, updatedAt: r.updated_at, deviceId: r.device_id, deleted: r.deleted === 1 }));
  }

  async writeRows(rows: EncryptedRow[]): Promise<void> {
    const db = await this.open();
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const r of rows) {
        await txn.runAsync(
          'INSERT OR REPLACE INTO rows (table_name, id, key_version, iv, ct, updated_at, device_id, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          r.table, r.id, r.keyVersion, r.iv, r.ct, r.updatedAt, r.deviceId, r.deleted ? 1 : 0,
        );
      }
    });
  }

  async loadRevision(): Promise<string | null> {
    const db = await this.open();
    const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'revision');
    return r?.value ?? null;
  }

  /** Phase 4A.5.14: compare-and-write inside one exclusive transaction (see StorageAdapter.writeRowsIfRevision). */
  async writeRowsIfRevision(rows: EncryptedRow[], expected: string | null, next: string, workspace: WorkspaceIdentity): Promise<boolean> {
    const db = await this.open();
    let ok = false;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await this.assertWorkspace(txn, workspace); // Phase 9I
      const cur = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'revision');
      if ((cur?.value ?? null) !== expected) return;
      for (const r of rows) {
        await txn.runAsync(
          'INSERT OR REPLACE INTO rows (table_name, id, key_version, iv, ct, updated_at, device_id, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          r.table, r.id, r.keyVersion, r.iv, r.ct, r.updatedAt, r.deviceId, r.deleted ? 1 : 0,
        );
      }
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'revision', next);
      ok = true;
    });
    return ok;
  }

  async replaceAll(meta: VaultMeta, rows: EncryptedRow[], generation: string, revision: string): Promise<void> {
    const db = await this.open();
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'revision', revision);
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'generation', generation);
      await txn.runAsync('DELETE FROM rows');
      for (const r of rows) {
        await txn.runAsync(
          'INSERT INTO rows (table_name, id, key_version, iv, ct, updated_at, device_id, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          r.table, r.id, r.keyVersion, r.iv, r.ct, r.updatedAt, r.deviceId, r.deleted ? 1 : 0,
        );
      }
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'vault', JSON.stringify(meta));
    });
  }

  /**
   * Phase 9K: conditional delete in ONE exclusive transaction: check the stored vault id and generation; if they match,
   * overwrite the wrapped keys and remove every meta and record row (the logical deletion, all or nothing). Otherwise
   * change nothing and throw. Only after that commit is the database file removed: on a phone one app process owns the
   * file, so nothing can create a workspace in between (unlike browser tabs). If the app stops before the file is
   * removed, an empty database remains, which reads as "no workspace".
   */
  async wipeIf(expected: WipeExpectation): Promise<void> {
    const db = await this.open();
    await db.withExclusiveTransactionAsync(async (txn) => {
      const v = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'vault');
      const g = await txn.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'generation');
      const meta = v ? (JSON.parse(v.value) as VaultMeta) : null;
      const change = wipeMismatch(meta, g?.value ?? null, expected);
      if (change) throw new WorkspaceChangedError(change);
      const junk = toBase64(ExpoCrypto.getRandomBytes(48));
      await txn.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'vault', JSON.stringify({ ...meta!, slots: meta!.slots.map((s) => ({ ...s, wrappedKey: junk, salt: junk, iv: junk })) }));
      await txn.runAsync('DELETE FROM meta');
      await txn.runAsync('DELETE FROM rows');
    });
    await db.closeAsync();
    this.db = null;
    await SQLite.deleteDatabaseAsync(this.name);
  }

  async getDeviceId(): Promise<string> {
    const db = await this.open();
    const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'device');
    if (r) return r.value;
    const id = `app_${Array.from(ExpoCrypto.getRandomBytes(8), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', 'device', id);
    return id;
  }
}
