import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fresh, onboard, PASS, TODAY, toDashboard, section } from './helpers';

/**
 * Phase 9I: two real tabs of one browser profile sharing the production build's IndexedDB. Reproduces the Phase 9H
 * defects (a stale tab reverting a passphrase change; a stale tab after Delete data) and covers restore. "No message"
 * tabs have BroadcastChannel removed before the app loads, so only the storage checks and revalidation protect them.
 */
const NEW = 'a brand new passphrase';
const ELSEWHERE = /changed in another tab or window/;

async function tab(context: BrowserContext, opts: { noMessages?: boolean } = {}): Promise<Page> {
  const p = await context.newPage();
  if (opts.noMessages) await p.addInitScript(() => { delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel; });
  await p.clock.setFixedTime(TODAY);
  await p.goto('/');
  return p;
}
async function unlock(p: Page, pass = PASS) {
  await p.getByLabel('Passphrase', { exact: true }).fill(pass);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
async function opens(context: BrowserContext, pass: string): Promise<boolean> {
  const p = await tab(context);
  await expect(p.getByRole('heading', { name: 'Unlock Clarity' }).or(p.getByRole('button', { name: 'Get started' }))).toBeVisible();
  if (await p.getByRole('button', { name: 'Get started' }).isVisible()) { await p.close(); return false; } // no workspace at all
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
async function changePassphrase(p: Page) {
  await settings(p);
  await section(p, 'Security');
  await p.getByRole('button', { name: 'Change', exact: true }).click();
  const dlg = p.getByRole('dialog', { name: 'Change passphrase' });
  await dlg.getByLabel('Current passphrase').fill(PASS);
  await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
  await dlg.getByLabel('Confirm passphrase').fill(NEW);
  await dlg.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(dlg).toHaveCount(0);
}
async function deleteAll(p: Page) {
  await settings(p);
  await section(p, 'Privacy & data');
  await p.getByRole('button', { name: 'Delete', exact: true }).click();
  await p.getByLabel('Type DELETE to confirm').fill('DELETE');
  await p.getByRole('button', { name: /Delete/ }).last().click();
  await expect(p.getByRole('button', { name: 'Get started' })).toBeVisible();
}
/** What this browser's Clarity database holds right now (read directly, without Dexie). */
const storage = (p: Page) => p.evaluate(() => new Promise<{ exists: boolean; vault: boolean; rows: number }>((res) => {
  void indexedDB.databases().then((dbs) => {
    if (!dbs.some((d) => d.name === 'clarity')) return res({ exists: false, vault: false, rows: 0 });
    const r = indexedDB.open('clarity');
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('rows')) { db.close(); return res({ exists: true, vault: false, rows: 0 }); }
      const t = db.transaction(['rows', 'meta']);
      const c = t.objectStore('rows').count();
      const v = t.objectStore('meta').get('vault');
      t.oncomplete = () => { res({ exists: true, vault: !!v.result, rows: c.result }); db.close(); };
    };
  });
}));
const lockedElsewhere = async (p: Page) => {
  await expect(p.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  await expect(p.getByTestId('lock-reason')).toHaveText(ELSEWHERE);
};
const noWorkspaceOnPage = async (p: Page) => {
  await expect(p.getByTestId('month-end')).toHaveCount(0);
  await expect(p.locator('body')).not.toContainText('$1,200.00');
};
/** A save in a stale tab, if it is still showing the form (it may already have noticed: focus/visibility recheck). */
async function blurSave(p: Page, value: string) {
  const field = p.getByLabel('Minimum cash reserve');
  if (!(await field.isVisible())) return;
  await field.fill(value).catch(() => undefined);
  await field.blur().catch(() => undefined);
}
async function visible(p: Page) {
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test.describe('cross-tab key slots and workspace integrity', () => {
  test('9H defect reproduced: a stale tab cannot revert a passphrase change (message missed: storage check)', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await settings(b);
    await section(b, 'Security');
    await changePassphrase(page);
    await b.getByRole('button', { name: 'Create new key' }).click(); // the 9H reversion trigger
    await lockedElsewhere(b);
    await noWorkspaceOnPage(b);
    expect(await opens(context, NEW)).toBe(true);
    expect(await opens(context, PASS)).toBe(false);
    await unlock(b, NEW); // the stale tab can simply unlock again with the new passphrase
  });

  test('with messages: the other tab leaves the screen at once after a passphrase change, before doing anything', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context);
    await unlock(b);
    await expect(b.getByTestId('safe-to-spend')).toBeVisible();
    await changePassphrase(page);
    await lockedElsewhere(b);
    await noWorkspaceOnPage(b);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible(); // the tab that made the change stays open
  });

  test('message missed: the tab becoming visible again is enough to find the change and lock', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await changePassphrase(page);
    await expect(b.getByTestId('safe-to-spend')).toBeVisible(); // no message, no action yet
    await visible(b);
    await lockedElsewhere(b);
  });

  test('9H defect reproduced: Delete data while another tab is open; it leaves the screen, writes nothing and nothing comes back', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await settings(b);
    await deleteAll(page);
    await blurSave(b, '11'); // the 9H trigger: a save in the stale tab
    await expect(b.getByTestId('welcome-notice')).toHaveText(/deleted or replaced in another tab/);
    await noWorkspaceOnPage(b);
    const s = await storage(page);
    expect(s.vault).toBe(false);
    expect(s.rows).toBe(0);
    expect(await opens(context, PASS)).toBe(false);
  });

  test('with messages: Delete data takes the workspace off the other tab at once', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context);
    await unlock(b);
    await deleteAll(page);
    await expect(b.getByTestId('welcome-notice')).toBeVisible();
    await noWorkspaceOnPage(b);
  });

  test('an old tab cannot damage a workspace created after Delete data', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await settings(b);
    await deleteAll(page);
    // a new workspace with another passphrase and balance, made in the first tab
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill(NEW);
    await page.getByLabel('Confirm passphrase').fill(NEW);
    await page.getByRole('checkbox', { name: /Create a recovery key/ }).uncheck();
    await page.getByRole('checkbox', { name: /cannot be recovered/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Current checking balance').fill('314');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Next payday').fill('2026-09-12');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByTestId('overview-month-end')).toBeVisible();
    const before = await storage(page);
    // the old tab now tries to save into it (if it has not already left the screen)
    await blurSave(b, '22');
    await visible(b);
    await expect(b.getByTestId('welcome-notice').or(b.getByTestId('lock-reason'))).toBeVisible();
    await noWorkspaceOnPage(b);
    expect(await storage(page)).toEqual(before);
    expect(await opens(context, PASS)).toBe(false);
    const c = await tab(context);
    await unlock(c, NEW);
    await expect(c.getByTestId('safe-to-spend').or(c.getByTestId('overview-month-end'))).toBeVisible();
    await expect(c.locator('body')).toContainText('$314.00');
  });

  test('restore while another tab is open: the stale tab is refused and locked; the restored workspace opens', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    await settings(page);
    await section(page, 'Backup & export');
    const dl = page.waitForEvent('download');
    await page.getByTestId('backup-btn').click();
    const file = await (await dl).path();
    expect(readFileSync(file, 'utf8')).toContain('"format":"clarity-backup"');
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await settings(b);
    // restore the backup (the same workspace) in the first tab
    await section(page, 'Backup & export');
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Restore a backup' });
    const chooser = page.waitForEvent('filechooser');
    await dlg.getByRole('button', { name: 'Choose backup file' }).click();
    await (await chooser).setFiles(file);
    await dlg.getByLabel('Passphrase at the time of the backup').fill(PASS);
    await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
    await expect(dlg).toHaveCount(0);
    const before = await storage(page);
    await blurSave(b, '33'); // the stale tab still holds the pre-restore workspace generation
    await lockedElsewhere(b);
    expect(await storage(page)).toEqual(before);
    await unlock(b); // the restored workspace opens with its own passphrase
    await settings(b);
    await expect(b.getByLabel('Minimum cash reserve')).toHaveValue('0.00'); // the refused save was not written
  });

  test('with messages: a restore takes the old workspace off the other tab at once', async ({ page, context }) => {
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    await settings(page);
    await section(page, 'Backup & export');
    const dl = page.waitForEvent('download');
    await page.getByTestId('backup-btn').click();
    const file = await (await dl).path();
    const b = await tab(context);
    await unlock(b);
    await section(page, 'Backup & export');
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Restore a backup' });
    const chooser = page.waitForEvent('filechooser');
    await dlg.getByRole('button', { name: 'Choose backup file' }).click();
    await (await chooser).setFiles(file);
    await dlg.getByLabel('Passphrase at the time of the backup').fill(PASS);
    await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
    await expect(dlg).toHaveCount(0);
    await lockedElsewhere(b);
    await noWorkspaceOnPage(b);
  });

  test('a sample-data (demo) tab in the same browser is never locked by another tab\'s changes', async ({ page, context }) => {
    // the demo is started first, from the welcome screen, in the same profile (same storage and message channel)
    const demo = await tab(context);
    await demo.getByRole('button', { name: 'Explore sample data' }).click();
    await expect(demo.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await fresh(page);
    await onboard(page, { withBill: false });
    await toDashboard(page);
    await changePassphrase(page);
    await visible(demo);
    await deleteAll(page);
    await visible(demo);
    await expect(demo.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(demo.getByRole('heading', { name: 'Unlock Clarity' })).toHaveCount(0);
  });
});
