import { expect, test } from '@playwright/test';
import { fresh, onboard, section, toDashboard } from './helpers';

test('Settings shows the build version and can check for updates', async ({ page }) => {
  await fresh(page);
  const id = await page.locator('meta[name="clarity-build"]').getAttribute('content');
  expect(id).toMatch(/^[0-9a-f]{7}$|^\d{4}-/);
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await page.getByRole('link', { name: /Settings/ }).first().click();
  await section(page, 'Privacy & data');
  await expect(page.getByTestId('app-version')).toHaveText(`Version ${id}`);
  await page.getByRole('button', { name: 'Check for updates' }).click();
  // Same build on the server, so either "latest" or (if the worker is still installing) "downloading".
  await expect(page.getByText(/You have the latest version|A new version is downloading/)).toBeVisible();
});

test('a newly downloaded version offers a Reload button (never reloads by itself)', async ({ page }) => {
  await fresh(page);
  // Wait until the service worker controls the page (first load installs it).
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(page.getByRole('button', { name: 'Explore sample data' })).toBeVisible();
  await expect(page.getByTestId('update-banner')).toHaveCount(0);

  // Simulate the new worker taking over, as happens after a deploy.
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  const banner = page.getByTestId('update-banner');
  await expect(banner).toContainText('A new version of Clarity is ready.');
  await expect(page.getByRole('button', { name: 'Explore sample data' })).toBeVisible(); // page did not reload

  await banner.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('button', { name: 'Explore sample data' })).toBeVisible();
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
});

/** Phase 53 (the owner's screenshot): the message lay over the moon on the unlock page, and over the menu and Add in the app. */
test('the update message covers nothing that is needed: unlock page, app, form; over the menu it waits', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  const banner = page.getByTestId('update-banner');
  const ready = () => page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); });
  /** Which of these it lies over. */
  const over = (...css: string[]) => banner.evaluate((el, list) => {
    const a = el.getBoundingClientRect();
    return list.filter((q) => { const found = [...document.querySelectorAll(q)]; if (!found.length) throw new Error(`no ${q}`); return found.some((x) => { const b = x.getBoundingClientRect(); return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top; }); });
  }, css);
  await ready();
  await expect(banner).toBeVisible();
  expect(await over('.appbar button', '.appbar a', 'h1', '.tabbar')).toEqual([]);
  // the menu fills the screen: the message waits until it is closed
  await page.locator('.appbar button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(banner).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(banner).toBeVisible();
  // in a form it stands in the form, where the keyboard's Tab reaches it
  await page.locator('.appbar-add').click();
  await expect(page.getByRole('dialog').getByTestId('update-banner')).toBeVisible();
  expect(await over('.dlg-close', '[role=dialog] h2', '[role=dialog] input', '.dialog-foot')).toEqual([]);

  await page.reload();
  await page.locator('.auth.lk').waitFor();
  await ready();
  await expect(banner).toBeVisible();
  expect(await over('.lk-sky', '.lk h1', '.lk form', '.lk .auth-foot')).toEqual([]);
  for (const b of await banner.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
