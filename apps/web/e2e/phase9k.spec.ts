import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fresh, onboard, PASS, TODAY, toDashboard, section } from './helpers';

/**
 * Phase 9K: Delete data is one conditional IndexedDB transaction (only the workspace the tab or lock screen holds), with
 * no database deletion afterwards. Reproduces the Phase 9J browser findings C1, C3 and C4 against the production build,
 * with two or more real tabs sharing one profile's storage. Test-page hooks (never the app) hold an encryption open,
 * record whether indexedDB.deleteDatabase is called, or make a store's clear() fail inside a transaction.
 */
const NEW = 'a brand new passphrase';
const ERASE_REFUSED = /Nothing was erased: the data on this device was changed in another tab or window/;

const HOOKS = () => {
  const w = window as unknown as { __t: Record<string, unknown> };
  const t: Record<string, unknown> = { holdEnc: null, held: 0, deleteDatabaseCalls: 0, failClear: false };
  w.__t = t;
  const enc = SubtleCrypto.prototype.encrypt;
  SubtleCrypto.prototype.encrypt = async function (this: SubtleCrypto, ...a: Parameters<SubtleCrypto['encrypt']>) {
    if (t.holdEnc) { t.held = (t.held as number) + 1; await (t.holdEnc as Promise<void>); }
    return enc.apply(this, a);
  } as SubtleCrypto['encrypt'];
  t.hold = () => { t.holdEnc = new Promise<void>((r) => { t.release = () => { t.holdEnc = null; r(); }; }); };
  // counts deleteDatabase calls; with `holdDelete`, holds the deletion until released (so a restore can commit first)
  const del = IDBFactory.prototype.deleteDatabase;
  IDBFactory.prototype.deleteDatabase = function (this: IDBFactory, name: string) {
    t.deleteDatabaseCalls = (t.deleteDatabaseCalls as number) + 1;
    if (!t.holdDelete) return del.call(this, name);
    const fake: Record<string, ((e: Event) => void) | null> = { onsuccess: null, onerror: null, onblocked: null };
    t.releaseDelete = () => {
      const r = del.call(indexedDB, name);
      r.onsuccess = (e) => fake.onsuccess?.(e);
      r.onerror = (e) => fake.onerror?.(e);
      r.onblocked = (e) => fake.onblocked?.(e as Event);
    };
    return fake as unknown as IDBOpenDBRequest;
  };
  const clear = IDBObjectStore.prototype.clear;
  IDBObjectStore.prototype.clear = function (this: IDBObjectStore) {
    if (t.failClear) throw new DOMException('simulated failure inside the delete transaction', 'UnknownError');
    return clear.call(this);
  };
};
const hook = <T,>(p: Page, key: string) => p.evaluate((k) => (window as unknown as { __t: Record<string, unknown> }).__t[k], key) as Promise<T>;
const set = (p: Page, key: string, v: unknown) => p.evaluate(([k, val]) => { (window as unknown as { __t: Record<string, unknown> }).__t[k as string] = val; }, [key, v] as const);

async function tab(context: BrowserContext, hooks = false): Promise<Page> {
  const p = await context.newPage();
  if (hooks) await p.addInitScript(HOOKS);
  await p.clock.setFixedTime(TODAY);
  await p.goto('/');
  return p;
}
async function unlock(p: Page, pass = PASS) {
  await p.getByLabel('Passphrase', { exact: true }).fill(pass);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
/** Does a fresh tab open the workspace with this passphrase? (false if no workspace or a wrong passphrase) */
async function opens(context: BrowserContext, pass: string): Promise<boolean> {
  const p = await tab(context);
  await expect(p.getByRole('heading', { name: 'Unlock Clarity' }).or(p.getByRole('button', { name: 'Get started' }))).toBeVisible();
  if (await p.getByRole('button', { name: 'Get started' }).isVisible()) { await p.close(); return false; }
  await p.getByLabel('Passphrase', { exact: true }).fill(pass);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
  const ok = await p.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await p.close();
  return ok;
}
const settings = async (p: Page) => {
  await p.getByRole('link', { name: 'Settings' }).click();
  await section(p, 'Preferences');
  await expect(p.getByLabel('Minimum cash reserve')).toBeVisible();
};
async function newWorkspace(p: Page, pass: string, balance: string) {
  await p.getByRole('button', { name: 'Get started' }).click();
  await p.getByLabel('Passphrase', { exact: true }).fill(pass);
  await p.getByLabel('Confirm passphrase').fill(pass);
  await p.getByRole('checkbox', { name: /Create a recovery key/ }).uncheck();
  await p.getByRole('checkbox', { name: /cannot be recovered/ }).check();
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByLabel('Current checking balance').fill(balance);
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByLabel('Next payday').fill('2026-09-12');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('button', { name: 'Skip' }).click();
  await expect(p.getByTestId('overview-month-end')).toBeVisible();
}
/** A backup of a different workspace (another profile), kept in memory. */
async function otherBackup(browser: Browser, pass: string, balance: string) {
  const ctx = await browser.newContext();
  const o = await ctx.newPage();
  await o.clock.setFixedTime(TODAY);
  await o.goto('/');
  await newWorkspace(o, pass, balance);
  await o.getByTestId('go-dashboard').click();
  await settings(o);
  await section(o, 'Backup & export');
  const dl = o.waitForEvent('download');
  await o.getByTestId('backup-btn').click();
  const file = { name: 'other.claritybackup', mimeType: 'application/json', buffer: readFileSync(await (await dl).path()) };
  await ctx.close();
  return file;
}
async function restore(p: Page, file: { name: string; mimeType: string; buffer: Buffer }, pass: string) {
  await settings(p);
  await section(p, 'Backup & export');
  await p.getByRole('button', { name: 'Restore', exact: true }).click();
  const dlg = p.getByRole('dialog', { name: 'Restore a backup' });
  const chooser = p.waitForEvent('filechooser');
  await dlg.getByRole('button', { name: 'Choose backup file' }).click();
  await (await chooser).setFiles(file);
  await dlg.getByLabel('Passphrase at the time of the backup').fill(pass);
  await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
  await expect(dlg).toHaveCount(0);
}
async function startDelete(p: Page) {
  await settings(p);
  await section(p, 'Privacy & data');
  await p.getByRole('button', { name: 'Delete', exact: true }).click();
  await p.getByLabel('Type DELETE to confirm').fill('DELETE');
  await p.getByRole('button', { name: 'Delete permanently' }).click();
}
async function lockScreenErase(l: Page) {
  await l.getByRole('button', { name: 'Forgot your passphrase?' }).click();
  await l.getByRole('button', { name: /Erase data on this device/ }).click();
  await l.getByLabel('Type DELETE to confirm').fill('DELETE');
  await l.getByRole('button', { name: 'Delete permanently' }).click();
}
/** The Clarity database right now, read directly. */
const storage = (p: Page) => p.evaluate(() => new Promise<{ exists: boolean; meta: string[]; rows: number }>((res) => {
  void indexedDB.databases().then((dbs) => {
    if (!dbs.some((d) => d.name === 'clarity')) return res({ exists: false, meta: [], rows: 0 });
    const r = indexedDB.open('clarity');
    r.onsuccess = () => {
      const db = r.result;
      const t = db.transaction(['meta', 'rows']);
      const k = t.objectStore('meta').getAllKeys();
      const c = t.objectStore('rows').count();
      t.oncomplete = () => { res({ exists: true, meta: (k.result as string[]).sort(), rows: c.result }); db.close(); };
    };
  });
}));

test.describe('conditional delete across tabs', () => {
  test('C1: a restore commits while another tab\'s Delete data is in progress: the delete is refused; the restored workspace survives and opens', async ({ page, context, browser }) => {
    const file = await otherBackup(browser, NEW, '777');
    await page.close();
    const a = await tab(context, true);
    await newWorkspace(a, PASS, '1200');
    await a.getByTestId('go-dashboard').click();
    const b = await tab(context);
    await unlock(b);
    // A: a save is under way (held), then Delete data: the delete waits for the save (Phase 9F)
    await settings(a);
    await a.evaluate(() => (window as unknown as { __t: { hold(): void } }).__t.hold());
    await a.getByLabel('Minimum cash reserve').fill('15');
    await a.getByLabel('Minimum cash reserve').blur();
    await expect.poll(() => hook<number>(a, 'held')).toBeGreaterThan(0);
    await section(a, 'Privacy & data');
    await a.getByRole('button', { name: 'Delete', exact: true }).click();
    await a.getByLabel('Type DELETE to confirm').fill('DELETE');
    await a.getByRole('button', { name: 'Delete permanently' }).click();
    // B restores a different workspace while A's delete is pending
    await restore(b, file, NEW);
    await a.evaluate(() => (window as unknown as { __t: { release(): void } }).__t.release());
    // A's save and delete are both refused: A shows the lock screen for what is there now
    await expect(a.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    expect(await hook<number>(a, 'deleteDatabaseCalls')).toBe(0);
    expect(await opens(context, NEW)).toBe(true);
    const c = await tab(context);
    await unlock(c, NEW);
    await expect(c.locator('body')).toContainText('$777.00');
  });

  test('a restore right after a completed delete survives: no database deletion runs afterwards', async ({ page, context, browser }) => {
    const file = await otherBackup(browser, NEW, '777');
    await page.close();
    const a = await tab(context, true);
    await newWorkspace(a, PASS, '1200');
    await a.getByTestId('go-dashboard').click();
    const b = await tab(context);
    await unlock(b);
    await set(a, 'holdDelete', true); // if a database deletion ever followed the delete, it would wait here
    await startDelete(a);
    await expect.poll(async () => (await hook<number>(a, 'deleteDatabaseCalls')) > 0 || (await a.getByRole('button', { name: 'Get started' }).isVisible())).toBe(true);
    const s = await storage(a);
    expect(s.exists).toBe(true); // the emptied database is kept
    expect(s.meta.filter((k) => k !== 'device')).toEqual([]);
    expect(s.rows).toBe(0);
    // B was told and left the screen; restore from a fresh tab's welcome screen
    const r = await tab(context);
    await r.getByRole('button', { name: 'Restore a backup' }).click();
    const chooser = r.waitForEvent('filechooser');
    await r.getByRole('button', { name: 'Choose backup file' }).click();
    await (await chooser).setFiles(file);
    await r.getByLabel('Passphrase used when the backup was made').fill(NEW);
    await r.getByRole('button', { name: 'Restore' }).click();
    await expect(r.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await a.evaluate(() => (window as unknown as { __t: { releaseDelete?: () => void } }).__t.releaseDelete?.()); // let any held deletion run now
    await a.waitForTimeout(1000);
    expect(await opens(context, NEW)).toBe(true); // the restored workspace is still there
    expect(await hook<number>(a, 'deleteDatabaseCalls')).toBe(0);
  });

  test('C3: a stale lock screen cannot erase a workspace restored in another tab; it explains and shows what is there now', async ({ page, context, browser }) => {
    const file = await otherBackup(browser, NEW, '777');
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const l = await tab(context);
    await expect(l.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible(); // for workspace 1
    await restore(page, file, NEW);
    await lockScreenErase(l);
    await expect(l.getByTestId('lock-reason')).toHaveText(ERASE_REFUSED);
    await expect(l.getByRole('dialog')).toHaveCount(0); // the erase dialog closed
    expect(await opens(context, NEW)).toBe(true);
    await unlock(l, NEW); // the refreshed lock screen is for the restored workspace
  });

  test('a stale lock screen cannot erase a workspace created after its own was deleted', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const l = await tab(context);
    await expect(l.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await startDelete(page);
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await newWorkspace(page, NEW, '314');
    const before = await storage(page);
    await lockScreenErase(l);
    await expect(l.getByTestId('lock-reason')).toHaveText(ERASE_REFUSED);
    expect(await storage(page)).toEqual(before);
    expect(await opens(context, NEW)).toBe(true);
  });

  test('a stale lock screen whose workspace was already deleted: nothing erased, the welcome screen says why', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const l = await tab(context);
    await expect(l.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await startDelete(page);
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await lockScreenErase(l);
    await expect(l.getByTestId('welcome-notice')).toHaveText(/Nothing was erased here: the data on this device had already been deleted/);
  });

  test('the lock screen erase of the workspace it shows still works', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    await page.getByRole('button', { name: 'Lock' }).click();
    await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await lockScreenErase(page);
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    const s = await storage(page);
    expect(s.meta.filter((k) => k !== 'device')).toEqual([]);
    expect(s.rows).toBe(0);
    expect(await opens(context, PASS)).toBe(false);
  });

  test('C4: debris from an interrupted older delete (records, generation, revision, no vault record): a new workspace is created, unlocks and saves', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    await page.close();
    // what the older delete left when the tab died after removing the vault record
    const raw = await tab(context);
    await raw.evaluate(() => new Promise<void>((res) => {
      const r = indexedDB.open('clarity');
      r.onsuccess = () => { const db = r.result; const t = db.transaction('meta', 'readwrite'); t.objectStore('meta').delete('vault'); t.oncomplete = () => { db.close(); res(); }; };
    }));
    const left = await storage(raw);
    expect(left.rows).toBeGreaterThan(0);
    expect(left.meta).toEqual(expect.arrayContaining(['generation', 'revision']));
    await raw.close();
    const n = await tab(context);
    await expect(n.getByRole('button', { name: 'Get started' })).toBeVisible();
    await newWorkspace(n, NEW, '314');
    expect(await opens(context, NEW)).toBe(true);
    const c = await tab(context);
    await unlock(c, NEW);
    await settings(c);
    await c.getByLabel('Minimum cash reserve').fill('25');
    await c.getByLabel('Minimum cash reserve').blur();
    await c.waitForTimeout(500);
    const again = await tab(context);
    await unlock(again, NEW);
    await settings(again);
    await expect(again.getByLabel('Minimum cash reserve')).toHaveValue('25.00');
  });

  test('a delete that fails inside its transaction leaves the workspace intact and openable', async ({ context }) => {
    const a = await tab(context, true);
    await newWorkspace(a, PASS, '1200');
    await a.getByTestId('go-dashboard').click();
    const before = await storage(a);
    await set(a, 'failClear', true);
    await startDelete(a);
    await a.waitForTimeout(1000);
    await set(a, 'failClear', false);
    expect(await storage(a)).toEqual(before);
    expect(await opens(context, PASS)).toBe(true);
  });
});
