import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Phase 12B: expo-sqlite's async calls on a real SQLite engine (Node's own `node:sqlite`) with real files, so
 * SQLiteAdapter's SQL, transactions and compare-and-write run for real. As in expo-sqlite, an exclusive transaction has
 * a connection of its own. Not a device: the engine is SQLite, the phone's native module is not involved.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => RawDb };
interface RawDb {
  exec(sql: string): void;
  prepare(sql: string): { get(...p: unknown[]): unknown; all(...p: unknown[]): unknown[]; run(...p: unknown[]): unknown };
  close(): void;
}
const folder = mkdtempSync(join(tmpdir(), 'clarity-sqlite-'));
export const cleanUp = () => rmSync(folder, { recursive: true, force: true });
/** `beforeCommit`: called when a transaction's work is done and it is about to commit. `noDelete`: the file can't be removed. */
export const control: { beforeCommit: (() => Promise<void>) | null; noDelete: boolean } = { beforeCommit: null, noDelete: false };

class Db {
  private raw: RawDb;
  constructor(private file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA busy_timeout = 0');
  }
  async execAsync(sql: string) { this.raw.exec(sql); }
  async getFirstAsync(sql: string, ...p: unknown[]) { return this.raw.prepare(sql).get(...p) ?? null; }
  async getAllAsync(sql: string, ...p: unknown[]) { return this.raw.prepare(sql).all(...p); }
  async runAsync(sql: string, ...p: unknown[]) { return this.raw.prepare(sql).run(...p); }
  async withExclusiveTransactionAsync(task: (txn: Db) => Promise<void>) {
    const txn = new Db(this.file);
    try {
      txn.raw.exec('BEGIN EXCLUSIVE');
      try {
        await task(txn);
        const pause = control.beforeCommit;
        control.beforeCommit = null;
        if (pause) await pause();
        txn.raw.exec('COMMIT');
      } catch (e) {
        txn.raw.exec('ROLLBACK');
        throw e;
      }
    } finally {
      txn.raw.close();
    }
  }
  async closeAsync() { this.raw.close(); }
}

export const sqliteReal = {
  openDatabaseAsync: async (name: string) => new Db(join(folder, name)),
  deleteDatabaseAsync: async (name: string) => {
    if (control.noDelete) throw new Error('unable to delete database file');
    for (const end of ['', '-wal', '-shm']) rmSync(join(folder, name + end), { force: true });
  },
};
