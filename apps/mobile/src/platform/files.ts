import { tr } from '@clarity/shared';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { withSharedFile } from './sharedFiles';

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

/** Phase 11C: this phone has nothing to share a file with. */
export class ShareUnavailableError extends Error {}

/**
 * Opens the system share sheet with a file. Returning means only that the sheet has closed: expo-sharing gives the same
 * answer whether the file was saved, sent or cancelled, on iOS and on Android. The copy outlives the sheet (sharedFiles.ts).
 */
export async function shareTextFile(fileName: string, text: string, mimeType: string, uti: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new ShareUnavailableError();
  await withSharedFile(fileName, text, (uri) => Sharing.shareAsync(uri, { mimeType, dialogTitle: fileName, UTI: uti }));
}

export const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
