import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, PASS, toDashboard, openFullForm } from './helpers';

/** Phase 11D. Automated Chromium only: nothing here says anything about Safari or a real phone. */
type Marks = Window & { same?: boolean; failed?: boolean };
const go = (p: Page, path: string) => p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const sts = (p: Page) => p.getByTestId('safe-to-spend');
async function start(page: Page) { await fresh(page); await onboard(page); await toDashboard(page); await expect(sts(page)).toHaveText('$1,200.00'); }

test.describe('1. a new version never throws away unsaved work without asking', () => {
  const banner = (p: Page) => p.getByTestId('update-banner');
  const WARNING = 'Reloading loses what you haven’t saved here.';
  /** The event a page gets when another tab switches versions (a real switch: update-switch.spec.ts). A mark on the page shows whether it reloaded. */
  async function newVersion(page: Page) {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.evaluate(() => { (window as Marks).same = true; navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); /* the first is the install, the second an update */ navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); });
    await expect(banner(page)).toContainText('A new version of Clarity is ready.');
  }
  const samePage = (page: Page) => page.evaluate(() => (window as Marks).same === true);

  for (const width of [390, 1280]) {
    test(`a half-filled form (${width} px): Reload warns first, Later keeps the typing, and the form still saves`, async ({ page }) => {
      await start(page);
      await page.setViewportSize({ width, height: 800 });
      await openFullForm(page, () => page.locator(width < 900 ? '.appbar-add' : '.sidebar-add').click());
      await page.getByTestId('amount').fill('45.10');
      await page.getByTestId('merchant').fill('Half typed');
      await newVersion(page);
      await banner(page).getByRole('button', { name: 'Reload' }).click();
      await expect(banner(page)).toContainText(WARNING);
      expect(await samePage(page)).toBe(true);
      await expect(page.getByTestId('merchant')).toHaveValue('Half typed');
      await banner(page).getByRole('button', { name: 'Later' }).click();
      await expect(banner(page)).toHaveCount(0);
      await expect(page.getByTestId('amount')).toHaveValue('45.10');
      await page.getByTestId('save-tx').click();
      await expect(sts(page)).toHaveText('$1,154.90'); // 1,200 − 45.10
      expect(await samePage(page)).toBe(true);
    });
  }

  test('a statement being reviewed: Reload warns, and Reload anyway reloads', async ({ page }) => {
    await start(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(join(dirname(fileURLToPath(import.meta.url)), 'statement.csv'));
    await page.getByTestId('date-format').selectOption('MM/DD/YYYY');
    await page.getByTestId('to-review').click();
    await expect(page.getByTestId('import-count')).toHaveText('7 selected');
    await newVersion(page);
    await banner(page).getByRole('button', { name: 'Reload' }).click();
    await expect(banner(page)).toContainText(WARNING);
    await expect(page.getByTestId('import-count')).toHaveText('7 selected');
    await banner(page).getByRole('button', { name: 'Reload anyway' }).click();
    await expect(page.getByLabel('Passphrase', { exact: true })).toBeVisible();
    expect(await samePage(page)).toBe(false);
  });

  test('nothing unsaved: one press of Reload is enough', async ({ page }) => {
    await start(page);
    await newVersion(page);
    await banner(page).getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByLabel('Passphrase', { exact: true })).toBeVisible();
  });
});

test('2. restore: a wrong passphrase, a damaged file or storage that fails half way changes nothing; then it restores exactly', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  await addExpense(page, '45.10', 'Before the backup');
  await go(page, '/settings#backup');
  const dl = page.waitForEvent('download');
  await page.getByTestId('backup-btn').click();
  const good = readFileSync(await (await dl).path());
  await page.getByTestId('backup-check').getByRole('button', { name: 'I have the file' }).click();
  await expect(page.locator('#backup').getByText(/Last backup /)).toBeVisible();
  await go(page, '/');
  await addExpense(page, '10.00', 'After the backup');
  await expect(sts(page)).toHaveText('$1,144.90');

  const dlg = page.getByRole('dialog', { name: 'Restore a backup' });
  const open = async (buffer: Buffer) => {
    await go(page, '/settings#backup');
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await dlg.getByRole('button', { name: 'Choose backup file' }).click();
    await (await chooser).setFiles({ name: 'b.claritybackup', mimeType: 'application/json', buffer });
  };
  const press = async (pass: string) => { await dlg.getByLabel('Passphrase at the time of the backup').fill(pass); await dlg.getByRole('button', { name: 'Replace data on this device' }).click(); };
  const untouched = async () => {
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await go(page, '/');
    await expect(sts(page)).toHaveText('$1,144.90');
  };

  await open(good);
  await press('not the passphrase');
  await expect(dlg.locator('.error-text')).toBeVisible();
  await untouched();

  const damaged = JSON.parse(good.toString('utf8'));
  damaged.rows[0].ct = damaged.rows[1].ct; // one record swapped for another
  await open(Buffer.from(JSON.stringify(damaged)));
  await press(PASS);
  await expect(dlg.locator('.error-text')).toBeVisible();
  await untouched();

  // the write fails after the old records were cleared, inside the same storage transaction
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, v: { key?: string }, ...k: IDBValidKey[]) { if (v?.key === 'vault') { (window as Marks).failed = true; throw new DOMException('full', 'QuotaExceededError'); } return put.call(this, v, ...k); };
  });
  await open(good);
  await press(PASS);
  await expect(dlg.locator('.error-text')).toBeVisible();
  expect(await page.evaluate(() => (window as Marks).failed)).toBe(true);
  await untouched();
  await page.reload(); // also what storage holds
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(sts(page)).toHaveText('$1,144.90');

  await open(good);
  await press(PASS);
  await expect(dlg).toHaveCount(0);
  await expect(page.getByTestId('backup-check')).toHaveCount(0); // no question left over from the replaced workspace
  await go(page, '/');
  await expect(sts(page)).toHaveText('$1,154.90'); // 1,200 − 45.10: the later 10.00 is gone
});

test('3. reduced motion: a new page appears whole at once, and the sidebar highlight jumps, both in the first frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  await page.evaluate(() => document.fonts.ready);
  // read the moment React puts the new page in, before anything can finish: a 1 ms animation or transition would still show here
  const seen = await page.evaluate(() => new Promise<{ fades: number; opacity: string; off: number }>((res) => {
    new MutationObserver((_, o) => {
      const e = document.querySelector('.main-inner')!;
      if (!e.querySelector('h1')?.textContent?.includes('Budget')) return;
      o.disconnect();
      const fades = e.getAnimations().length, opacity = getComputedStyle(e).opacity;
      requestAnimationFrame(() => { // the first frame: the mark is on the new item already, not on its way (Phase 57)
        const m = document.querySelector('.nav-main .nav-thumb')!.getBoundingClientRect(), i = document.querySelector('.nav-main .nav-item[aria-current="page"]')!.getBoundingClientRect();
        res({ fades, opacity, off: Math.round(Math.abs(m.top + m.height / 2 - i.top - i.height / 2)) });
      });
    }).observe(document.querySelector('.main')!, { childList: true, subtree: true });
    [...document.querySelectorAll<HTMLElement>('.nav-main .nav-item')].find((x) => x.textContent?.includes('Budget'))!.click();
  }));
  expect(seen).toEqual({ fades: 0, opacity: '1', off: 0 });
});
