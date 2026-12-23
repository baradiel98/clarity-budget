import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PASS, TODAY, section } from './helpers';

/**
 * Phase 9M (audit M1): a tab's own Settings › Restore must never leave it stuck on "Locking Clarity…".
 * The race, made deterministic with test-page hooks (never the app): in tab A, a save of the old workspace is held open
 * (WebCrypto encrypt) so the old store's save-safe lock has to wait, and the restore is held part-way (WebCrypto decrypt,
 * before anything is replaced). Tab B then changes the old workspace (a real cross-tab message), so A starts locking the
 * old store while the restore is still running. The restore is released and installs the new workspace; only after that
 * does the old store's lock finish. Production build, real vaults and real cryptography.
 */
const NEW = 'a brand new passphrase';
const OTHER = 'yet another passphrase';

const HOOKS = () => {
  const w = window as unknown as { __t: Record<string, unknown> };
  const t: Record<string, unknown> = { holdEnc: null, holdDec: null, encHeld: 0, decHeld: 0, encDone: 0 };
  w.__t = t;
  const enc = SubtleCrypto.prototype.encrypt;
  const dec = SubtleCrypto.prototype.decrypt;
  SubtleCrypto.prototype.encrypt = async function (this: SubtleCrypto, ...a: Parameters<SubtleCrypto['encrypt']>) {
    if (t.holdEnc) { t.encHeld = (t.encHeld as number) + 1; await (t.holdEnc as Promise<void>); }
    const r = await enc.apply(this, a);
    t.encDone = (t.encDone as number) + 1;
    return r;
  } as SubtleCrypto['encrypt'];
  SubtleCrypto.prototype.decrypt = async function (this: SubtleCrypto, ...a: Parameters<SubtleCrypto['decrypt']>) {
    if (t.holdDec) { t.decHeld = (t.decHeld as number) + 1; await (t.holdDec as Promise<void>); }
    return dec.apply(this, a);
  } as SubtleCrypto['decrypt'];
  // L1: make IndexedDB clear() fail inside the delete transaction, and count how often deletion is attempted
  t.failClear = false;
  t.clearCalls = 0;
  const clear = IDBObjectStore.prototype.clear;
  IDBObjectStore.prototype.clear = function (this: IDBObjectStore) {
    t.clearCalls = (t.clearCalls as number) + 1;
    if (t.failClear) throw new DOMException('simulated storage failure', 'UnknownError');
    return clear.call(this);
  };
  const gate = (name: string) => { t[`hold${name}`] = new Promise<void>((r) => { t[`release${name}`] = () => { t[`hold${name}`] = null; r(); }; }); };
  t.gate = gate;
};
const hook = <T,>(p: Page, key: string) => p.evaluate((k) => (window as unknown as { __t: Record<string, unknown> }).__t[k], key) as Promise<T>;
const gate = (p: Page, name: 'Enc' | 'Dec') => p.evaluate((n) => ((window as unknown as { __t: { gate(n: string): void } }).__t.gate(n)), name);
const release = (p: Page, name: 'Enc' | 'Dec') => p.evaluate((n) => ((window as unknown as { __t: Record<string, () => void> }).__t[`release${n}`]!()), name);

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
  await p.getByTestId('go-dashboard').click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
/** A backup of a different workspace (made in another profile), kept in memory. */
async function backupOf(browser: Browser, pass: string, balance: string) {
  const ctx = await browser.newContext();
  const o = await ctx.newPage();
  await o.clock.setFixedTime(TODAY);
  await o.goto('/');
  await newWorkspace(o, pass, balance);
  await settings(o);
  await section(o, 'Backup & export');
  const dl = o.waitForEvent('download');
  await o.getByTestId('backup-btn').click();
  const file = { name: 'b.claritybackup', mimeType: 'application/json', buffer: readFileSync(await (await dl).path()) };
  await ctx.close();
  return file;
}
const settings = async (p: Page) => {
  await p.getByRole('link', { name: 'Settings' }).click();
  await section(p, 'Preferences');
  await expect(p.getByLabel('Minimum cash reserve')).toBeVisible();
};
async function openRestore(p: Page, file: { name: string; mimeType: string; buffer: Buffer }, pass: string) {
  await section(p, 'Backup & export');
  await p.getByRole('button', { name: 'Restore', exact: true }).click();
  const dlg = p.getByRole('dialog', { name: 'Restore a backup' });
  const chooser = p.waitForEvent('filechooser');
  await dlg.getByRole('button', { name: 'Choose backup file' }).click();
  await (await chooser).setFiles(file);
  await dlg.getByLabel('Passphrase at the time of the backup').fill(pass);
  return dlg;
}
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
const showsRestored = async (p: Page) => {
  await expect(p.getByTestId('locking')).toHaveCount(0);
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await p.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(p.locator('body')).toContainText('$777.00');
  await expect(p.locator('body')).not.toContainText('$1,200.00'); // nothing from the old workspace
};

/**
 * Tab A: the old workspace (PASS, $1,200) with a save held open, then its own restore of `file` (NEW, $777) held before
 * anything is replaced. `disturb` makes tab B change the old workspace while A's restore is held.
 */
async function raceRestore(context: BrowserContext, file: { name: string; mimeType: string; buffer: Buffer }, disturb: (b: Page) => Promise<void>) {
  const a = await tab(context, true);
  await newWorkspace(a, PASS, '1200');
  const b = await tab(context);
  await unlock(b);
  await settings(a);
  // 1. a save in A that keeps the old store busy (so its save-safe lock has to wait)
  await gate(a, 'Enc');
  await a.getByLabel('Minimum cash reserve').fill('15');
  await a.getByLabel('Minimum cash reserve').blur();
  await expect.poll(() => hook<number>(a, 'encHeld')).toBeGreaterThan(0);
  // 2. A restores; the restore is held before it replaces anything
  const dlg = await openRestore(a, file, NEW);
  await gate(a, 'Dec');
  await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
  await expect.poll(() => hook<number>(a, 'decHeld')).toBeGreaterThan(0);
  // 3. B changes the old workspace: A is told and starts locking the old store, which must wait for the held save
  await disturb(b);
  await expect(a.getByTestId('locking')).toBeVisible(); // the race state is reached: A is waiting on the OLD store
  // 4. the restore completes and installs the new workspace while the old store's lock is still waiting
  await release(a, 'Dec');
  return { a, b };
}

test.describe('M1: own restore while the old workspace is being locked', () => {
  test('the restored workspace becomes accessible; the old store\'s late lock cannot cover or replace it', async ({ context, browser }) => {
    const file = await backupOf(browser, NEW, '777');
    const { a, b } = await raceRestore(context, file, async (bTab) => {
      await settings(bTab);
      await section(bTab, 'Security');
      await bTab.getByRole('button', { name: 'Change', exact: true }).click();
      const dlg = bTab.getByRole('dialog', { name: 'Change passphrase' });
      await dlg.getByLabel('Current passphrase').fill(PASS);
      await dlg.getByLabel('Passphrase', { exact: true }).fill(OTHER);
      await dlg.getByLabel('Confirm passphrase').fill(OTHER);
      await dlg.getByRole('button', { name: 'Change passphrase' }).click();
      await expect(dlg).toHaveCount(0);
    });
    await showsRestored(a); // not stuck on "Locking Clarity…"
    // 5. now the old store's held save finishes (refused: its workspace is gone) and its lock completes
    const before = await hook<number>(a, 'encDone');
    await release(a, 'Enc');
    await expect.poll(() => hook<number>(a, 'encDone')).toBeGreaterThan(before);
    await a.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
    await showsRestored(a); // still the restored workspace: the stale lock did not cover, lock or replace it
    await settings(a);
    await expect(a.getByLabel('Minimum cash reserve')).toHaveValue('0.00'); // the old save was not written into it
    // the other tab, still on the replaced workspace, is told and locked
    await expect(b.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    expect(await opens(context, NEW)).toBe(true);
    expect(await opens(context, OTHER)).toBe(false);
  });

  test('a genuine replacement by another tab during the restore: the last restore wins; each tab shows the right thing', async ({ context, browser }) => {
    const file = await backupOf(browser, NEW, '777');
    const third = await backupOf(browser, OTHER, '555');
    const { a, b } = await raceRestore(context, file, async (bTab) => {
      // B replaces the old workspace with a third one while A's restore is held
      await settings(bTab);
      const dlg = await openRestore(bTab, third, OTHER);
      await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
      await expect(dlg).toHaveCount(0);
    });
    // A's restore then replaces everything (restore semantics): A shows its restored workspace, not stuck, not the third
    await showsRestored(a);
    await expect(a.locator('body')).not.toContainText('$555.00');
    const before = await hook<number>(a, 'encDone');
    await release(a, 'Enc');
    await expect.poll(() => hook<number>(a, 'encDone')).toBeGreaterThan(before);
    await a.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
    await showsRestored(a);
    // B held the third workspace, which A's restore replaced. A's message names the workspace that was there when A's
    // restore STARTED (the old one), so B relies on the storage check, as designed: its next recheck locks it
    await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(b.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await expect(b.locator('body')).not.toContainText('$555.00');
    expect(await opens(context, NEW)).toBe(true);
    expect(await opens(context, OTHER)).toBe(false);
  });
});

/** What the Clarity database holds right now, read directly. */
const storage = (p: Page) => p.evaluate(() => new Promise<{ meta: string[]; rows: number }>((res) => {
  const r = indexedDB.open('clarity');
  r.onsuccess = () => { const db = r.result; const t = db.transaction(['meta', 'rows']); const k = t.objectStore('meta').getAllKeys(); const c = t.objectStore('rows').count(); t.oncomplete = () => { res({ meta: (k.result as string[]).sort(), rows: c.result }); db.close(); }; };
}));
const setHook = (p: Page, key: string, v: unknown) => p.evaluate(([k, val]) => { (window as unknown as { __t: Record<string, unknown> }).__t[k as string] = val; }, [key, v] as const);

test.describe('L1: the erase dialog after a failed delete', () => {
  for (const where of ['settings', 'lock screen'] as const) {
    test(`a genuine storage failure (${where}): a clear error, the dialog usable again, nothing deleted, no automatic retry; a retry then works`, async ({ context }) => {
      const a = await tab(context, true);
      await newWorkspace(a, PASS, '1200');
      let dlg;
      if (where === 'settings') {
        await settings(a);
        await section(a, 'Privacy & data');
        await a.getByRole('button', { name: 'Delete', exact: true }).click();
        dlg = a.getByRole('dialog', { name: 'Delete all data on this device' });
      } else {
        await a.getByRole('button', { name: 'Lock' }).click();
        await a.getByRole('button', { name: 'Forgot your passphrase?' }).click();
        await a.getByRole('button', { name: /Erase data on this device/ }).click();
        dlg = a.getByRole('dialog', { name: 'Erase data on this device' });
      }
      const before = await storage(a);
      await dlg.getByLabel('Type DELETE to confirm').fill('DELETE');
      await setHook(a, 'failClear', true);
      const callsBefore = await hook<number>(a, 'clearCalls');
      await dlg.getByRole('button', { name: 'Delete permanently' }).click();
      await expect(dlg.getByTestId('erase-error')).toHaveText(/Nothing was deleted: .*Your data is unchanged\. Try again/);
      await expect(dlg.getByRole('button', { name: 'Delete permanently' })).toBeEnabled(); // not stuck busy
      expect((await hook<number>(a, 'clearCalls')) - callsBefore).toBe(1); // one attempt, not retried
      expect(await storage(a)).toEqual(before); // the transaction rolled back: nothing deleted
      await setHook(a, 'failClear', false);
      await dlg.getByRole('button', { name: 'Delete permanently' }).click(); // the person tries again
      await expect(a.getByRole('button', { name: 'Get started' })).toBeVisible();
      const s = await storage(a);
      expect(s.meta.filter((k) => k !== 'device')).toEqual([]);
      expect(s.rows).toBe(0);
    });
  }

  test('a workspace identity mismatch keeps its own explanation (no error text, nothing erased)', async ({ context, browser }) => {
    const file = await backupOf(browser, NEW, '777');
    const a = await tab(context);
    await newWorkspace(a, PASS, '1200');
    const l = await tab(context); // lock screen for the first workspace
    await expect(l.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await settings(a);
    const dlg = await openRestore(a, file, NEW);
    await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
    await expect(dlg).toHaveCount(0);
    await l.getByRole('button', { name: 'Forgot your passphrase?' }).click();
    await l.getByRole('button', { name: /Erase data on this device/ }).click();
    await l.getByLabel('Type DELETE to confirm').fill('DELETE');
    await l.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(l.getByTestId('lock-reason')).toHaveText(/Nothing was erased: the data on this device was changed in another tab or window/);
    await expect(l.getByTestId('erase-error')).toHaveCount(0);
    await expect(l.getByRole('dialog')).toHaveCount(0);
    expect(await opens(context, NEW)).toBe(true);
  });
});

