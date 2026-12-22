import { BACKUP_EXTENSION } from '@clarity/security';
import { tr } from '@clarity/shared';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface PickedFile {
  name: string;
  size: number;
  text: string;
}

/** Pick a file, read it, then delete the app's cached copy. Nothing leaves the device. */
export async function pickTextFile(types: string[]): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const f = new File(a.uri);
  try {
    const size = a.size ?? f.size ?? 0;
    if (size > 50 * 1024 * 1024) throw new Error(tr('This file is too large.', 'Este archivo es demasiado grande.'));
    return { name: a.name, size, text: await f.text() };
  } finally {
    try {
      if (f.exists) f.delete();
    } catch {
      /* cached copy cleanup is best-effort */
    }
  }
}

/** Write to the cache, open the system share sheet (Save to Files / Drive), then delete the temp file. */
export async function shareTextFile(fileName: string, text: string, mimeType: string, uti?: string): Promise<void> {
  const f = new File(Paths.cache, fileName);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  try {
    await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: fileName, ...(uti ? { UTI: uti } : {}) });
  } finally {
    try {
      f.delete();
    } catch {
      /* best-effort */
    }
  }
}

/** Phase 11C: this phone has nothing to share a file with. */
export class ShareUnavailableError extends Error {}

/** The app's own temporary copies of encrypted backups. */
export function removeSharedBackups(): void {
  try {
    for (const f of Paths.cache.list()) if (f instanceof File && f.name.endsWith(BACKUP_EXTENSION)) f.delete();
  } catch {
    /* best-effort: the system clears the cache too, and the copy is encrypted */
  }
}

/**
 * Phase 11C: opens the system share sheet with an encrypted backup. Returning means only that the sheet has closed:
 * expo-sharing gives the same answer whether the file was saved, sent or cancelled, on iOS and on Android. The temporary
 * copy stays until the person answers, because on Android the chosen app may still be reading it at this point.
 */
export async function shareBackupFile(fileName: string, text: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new ShareUnavailableError();
  removeSharedBackups();
  const f = new File(Paths.cache, fileName);
  try {
    f.create();
    f.write(text);
    if ((await f.text()) !== text) throw new Error('incomplete file'); // e.g. the phone is full
    await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: fileName, UTI: 'public.json' });
  } catch (e) {
    removeSharedBackups();
    throw e;
  }
}

export const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
