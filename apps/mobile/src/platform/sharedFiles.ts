import { Directory, File, Paths } from 'expo-file-system';

/**
 * Phase 11D: the temporary copies handed to the system share sheet, each in its own folder `cache/shared/<time>/`.
 *
 * No platform says when the receiving app has finished with a file: on Android `shareAsync` resolves when the chooser
 * closes, which can be before the chosen app has opened the file. So a copy is never deleted because the sheet closed.
 * It is kept for an hour after that, then removed the next time Clarity checks: at start, on return, each minute while
 * open, and before the next share. "Delete all data" and restoring a backup remove every copy at once (`removeAllCopies`).
 */
export const KEEP_SHARED_MS = 60 * 60_000;
const root = () => new Directory(Paths.cache, 'shared');
/** This run's shares: when the sheet closed, or null while it is open. Copies from earlier runs go by their folder's time. */
const closedAt = new Map<string, number | null>();

/** Copies that were to go at once but could not be deleted: no longer kept for the hour, tried again at every check. */
const overdue = new Map<string, File | Directory>();

/**
 * Phase 12B: other folders in Clarity's own cache that hold copies of its files, made by the system parts it uses:
 *  - `expo-sharing-tmp` (iPhone): expo-sharing copies a file here when its ending isn't the declared type's own, as with
 *    an encrypted backup (`.claritybackup`), and otherwise removes it only at the next share or start;
 *  - `DocumentPicker`: the copy of a chosen statement or backup, left if Clarity was closed before it had read it.
 */
const OTHER_COPIES = ['expo-sharing-tmp', 'DocumentPicker'];

/** Deletes one copy; true if it is gone. */
function remove(f: File | Directory): boolean {
  try {
    if (f.exists) f.delete();
  } catch {
    /* looked at below */
  }
  if (f.exists) return false;
  overdue.delete(f.uri);
  return true;
}

/**
 * Removes every temporary copy Clarity owns, whatever its age. True only if none is left. What an app or the person saved
 * elsewhere is outside Clarity and is neither touched nor counted.
 */
export function removeAllCopies(): boolean {
  let clean = true;
  for (const dir of [root(), ...OTHER_COPIES.map((n) => new Directory(Paths.cache, n))]) {
    try {
      if (!dir.exists) continue;
      for (const f of dir.list()) {
        if (remove(f)) closedAt.delete(f.name);
        else {
          clean = false;
          overdue.set(f.uri, f);
        }
      }
    } catch {
      clean = false; // it can't be read, so it can't be said to be empty
    }
  }
  return clean;
}

/** Removes the shared copies whose hour is up. One that can't be deleted is tried again at the next check. */
export function removeSharedFiles(now = Date.now()): void {
  try {
    for (const f of [...overdue.values()]) remove(f);
    if (!root().exists) return;
    for (const f of root().list()) {
      const closed = closedAt.get(f.name);
      if (closed === null) continue; // the sheet is open
      const age = now - (closed ?? Number.parseInt(f.name, 10));
      if (Math.abs(age) < KEEP_SHARED_MS) continue; // a time far in the future (clock set back) counts as old
      if (remove(f)) closedAt.delete(f.name);
    }
  } catch {
    /* best-effort: the system clears the cache too */
  }
}

/** Writes the file, checks that all of it was written, and runs `share`. If any of that fails, nobody has the copy: it is deleted. */
export async function withSharedFile(fileName: string, text: string, share: (uri: string) => Promise<unknown>): Promise<void> {
  removeSharedFiles();
  let id = String(Date.now());
  for (let n = 1; new Directory(root(), id).exists; n++) id = `${Date.now()}-${n}`; // never touch an earlier copy: it may still be in use
  const dir = new Directory(root(), id);
  closedAt.set(id, null);
  try {
    dir.create({ intermediates: true });
    const f = new File(dir, fileName);
    const bytes = new TextEncoder().encode(text);
    f.create();
    f.write(bytes);
    if (f.size !== bytes.length) throw new Error('incomplete file'); // e.g. the phone is full
    await share(f.uri);
    closedAt.set(id, Date.now());
  } catch (e) {
    closedAt.delete(id);
    try {
      if (dir.exists) dir.delete();
    } catch {
      /* removed by a later check */
    }
    throw e;
  }
}
