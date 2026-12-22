/**
 * Phase 11D: an in-memory stand-in for the parts of expo-file-system 58 that files.ts and sharedFiles.ts use. Checked
 * against the installed source: `create` refuses an existing path, `delete` throws when nothing is there and removes a
 * folder with its contents, `list` throws for a missing folder.
 */
const path = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri).replace(/\/$/, '')).join('/');
export const disk = { files: new Map<string, Uint8Array>(), dirs: new Set<string>(), full: false, locked: false };
export const resetDisk = () => { disk.files.clear(); disk.dirs.clear(); disk.full = false; disk.locked = false; };
/** The names of all files left on the disk. */
export const names = () => [...disk.files.keys()].map((k) => k.split('/').pop()!);
export const contents = (uri: string) => { const b = disk.files.get(uri); if (!b) throw new Error(`No such file: ${uri}`); return new TextDecoder().decode(b); };
export class File {
  uri: string;
  constructor(...parts: unknown[]) { this.uri = path(parts); }
  get name() { return this.uri.split('/').pop()!; }
  get exists() { return disk.files.has(this.uri); }
  get size() { return disk.files.get(this.uri)?.length ?? null; }
  create() {
    if (this.exists || !disk.dirs.has(this.uri.slice(0, this.uri.lastIndexOf('/')))) throw new Error('unable to create');
    disk.files.set(this.uri, new Uint8Array());
  }
  write(b: Uint8Array) { disk.files.set(this.uri, disk.full ? b.slice(0, 10) : b); }
  async text() { return contents(this.uri); }
  delete() { if (disk.locked || !disk.files.delete(this.uri)) throw new Error('unable to delete'); }
}
export class Directory {
  uri: string;
  constructor(...parts: unknown[]) { this.uri = path(parts); }
  get name() { return this.uri.split('/').pop()!; }
  get exists() { return disk.dirs.has(this.uri); }
  create(o: { intermediates?: boolean } = {}) {
    if (this.exists || !o.intermediates) throw new Error('unable to create');
    for (let p = this.uri; p !== 'file:///cache'; p = p.slice(0, p.lastIndexOf('/'))) disk.dirs.add(p);
  }
  list(): (File | Directory)[] {
    if (!this.exists) throw new Error('missing');
    const child = (k: string) => k.startsWith(`${this.uri}/`) && !k.slice(this.uri.length + 1).includes('/');
    return [...[...disk.dirs].filter(child).map((d) => new Directory(d)), ...[...disk.files.keys()].filter(child).map((f) => new File(f))];
  }
  delete() {
    if (disk.locked || !this.exists) throw new Error('unable to delete');
    for (const k of [...disk.files.keys()]) if (k.startsWith(`${this.uri}/`)) disk.files.delete(k);
    for (const k of [...disk.dirs]) if (k === this.uri || k.startsWith(`${this.uri}/`)) disk.dirs.delete(k);
  }
}
export const Paths = { cache: 'file:///cache' };
