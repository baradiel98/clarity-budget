import { Directory, File, Paths } from 'expo-file-system';

/**
 * Phase 11D: the temporary copies handed to the system share sheet, each in its own folder `cache/shared/<time>/`.
 *
 * No platform says when the receiving app has finished with a file: on Android `shareAsync` resolves when the chooser
 * closes, which can be before the chosen app has opened the file. So a copy is never deleted because the sheet closed.
 * It is kept for an hour after that, then removed the next time Clarity checks: at start, on return, each minute while
 * open, and before the next share. "Delete all data" removes every copy at once.
 */
export const KEEP_SHARED_MS = 60 * 60_000;
const root = () => new Directory(Paths.cache, 'shared');
/** This run's shares: when the sheet closed, or null while it is open. Copies from earlier runs go by their folder's time. */
const closedAt = new Map<string, number | null>();

export function removeSharedFiles(all = false, now = Date.now()): void {
  try {
    if (!root().exists) return;
    for (const f of root().list()) {
      const closed = closedAt.get(f.name);
      if (!all && closed === null) continue; // the sheet is open
      const age = now - (closed ?? Number.parseInt(f.name, 10));
      if (!all && Math.abs(age) < KEEP_SHARED_MS) continue; // a time far in the future (clock set back) counts as old
      try {
        f.delete();
        closedAt.delete(f.name);
      } catch {
        /* tried again at the next check */
      }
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
