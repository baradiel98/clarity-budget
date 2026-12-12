import { st } from './language';
import type { EncryptedRow } from './records';
import { isVaultMeta, type VaultMeta } from './vault';

/**
 * Cross-platform encrypted backup (.claritybackup). Plain JSON whose financial content is
 * entirely ciphertext. Restorable on web or mobile with the passphrase that was current
 * when the backup was made, or with the recovery key.
 */
export const BACKUP_FORMAT = 'clarity-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_EXTENSION = '.claritybackup';
export const BACKUP_MIME = 'application/json';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  schemaVersion: number;
  createdAt: number;
  appPlatform: 'web' | 'ios' | 'android' | 'test';
  vault: VaultMeta;
  rows: EncryptedRow[];
}

export function makeBackup(vault: VaultMeta, rows: EncryptedRow[], schemaVersion: number, createdAt: number, appPlatform: BackupFile['appPlatform']): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion,
    createdAt,
    appPlatform,
    vault,
    rows: rows.filter((r) => !r.deleted),
  };
}

export const serializeBackup = (b: BackupFile): string => JSON.stringify(b);

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

/** Validate structure before attempting any decryption. */
export function parseBackup(text: string, maxBytes = 50 * 1024 * 1024): BackupFile {
  if (text.length > maxBytes) throw new BackupFormatError(st('This backup file is too large.', 'Este archivo de copia de seguridad es demasiado grande.'));
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupFormatError(st('This file is not a Clarity backup.', 'Este archivo no es una copia de seguridad de Clarity.'));
  }
  const b = data as BackupFile;
  if (!b || b.format !== BACKUP_FORMAT) throw new BackupFormatError(st('This file is not a Clarity backup.', 'Este archivo no es una copia de seguridad de Clarity.'));
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) throw new BackupFormatError(st('This backup was made by a newer version of Clarity. Update the app and try again.', 'Esta copia de seguridad se hizo con una versión más nueva de Clarity. Actualiza la app e inténtalo de nuevo.'));
  if (!isVaultMeta(b.vault)) throw new BackupFormatError(st('The backup is missing its key information.', 'A la copia de seguridad le falta su información de claves.'));
  if (!Array.isArray(b.rows)) throw new BackupFormatError(st('The backup has no data.', 'La copia de seguridad no tiene datos.'));
  for (const r of b.rows) {
    if (typeof r?.table !== 'string' || typeof r.id !== 'string' || typeof r.ct !== 'string' || typeof r.iv !== 'string') {
      throw new BackupFormatError(st('The backup is damaged.', 'La copia de seguridad está dañada.'));
    }
  }
  return b;
}
