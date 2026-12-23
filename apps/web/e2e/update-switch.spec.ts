import { cpSync, mkdtempSync, readFileSync, existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, PASS, toDashboard, toTransactions, section } from './helpers';

/**
 * A real version change: the built app served as version "1111111", then as "2222222" on the same address, with the real
 * service worker. (update.spec.ts only simulates the event, which is how updates that never switched on went unnoticed.)
 */
const dist = join(dirname(fileURLToPath(import.meta.url)), '../dist');
const TYPES: Record<string, string> = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const V1 = '1111111';
const V2 = '2222222';
let root: string;
let server: Server;
let url: string;
let serving = V1;

function makeVersion(id: string): void {
  const dir = join(root, id);
  cpSync(dist, dir, { recursive: true });
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const old = html.match(/name="clarity-build" content="([^"]+)"/)![1]!;
  writeFileSync(join(dir, 'index.html'), html.replaceAll(old, id));
  // the worker lists index.html with a content hash; a real deploy changes it, so each version gets its own
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
  const next = sw.replace(/(url:"index\.html",revision:")[^"]+/, `$1${id}`);
  expect(next).not.toBe(sw);
  writeFileSync(join(dir, 'sw.js'), next);
}

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'clarity-update-'));
  makeVersion(V1);
  makeVersion(V2);
  server = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split('?')[0]!);
    let file = join(root, serving, path);
    if (!existsSync(file) || statSync(file).isDirectory()) {
      if (extname(path)) { res.writeHead(404).end(); return; }
      file = join(root, serving, 'index.html');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=0' });
    res.end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, 'localhost', ok));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(async () => {
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  rmSync(root, { recursive: true, force: true });
});
test.beforeEach(() => { serving = V1; });
test.use({ baseURL: async ({ browserName }, use) => { void browserName; await use(url); } });

const version = (page: Page) => page.locator('meta[name="clarity-build"]').getAttribute('content');
const banner = (page: Page) => page.getByTestId('update-banner');
const reload = (page: Page) => banner(page).getByRole('button', { name: 'Reload' });
const start = (page: Page) => page.getByRole('button', { name: 'Get started' });
/** Version 1 installed and in control of the page, as on any visit after the first. */
async function installed(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('one press of Reload opens the new version, and the saved data is still there', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await addExpense(page, '45.10', 'Corner Shop');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$1,154.90'); // 1,200 − 45.10
  await installed(page);
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  expect(await version(page)).toBe(V1);
  await expect(banner(page)).toHaveCount(0);

  serving = V2;
  await page.reload(); // the old version still opens, and the new one downloads behind it
  expect(await version(page)).toBe(V1);
  await expect(banner(page)).toContainText('A new version of Clarity is ready.');
  await reload(page).click();
  await expect.poll(() => version(page).catch(() => null)).toBe(V2);
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Passphrase', { exact: true }).press('Enter');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$1,154.90');
  await toTransactions(page);
  await expect(page.getByText('Corner Shop').first()).toBeVisible();
});

test('nothing reloads by itself, and an update left for later is offered again on the next visit', async ({ page }) => {
  await fresh(page);
  await installed(page);
  await start(page).click();
  await page.getByLabel('Passphrase', { exact: true }).fill('half typed');
  serving = V2;
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
  await expect(banner(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByLabel('Passphrase', { exact: true })).toHaveValue('half typed');
  expect(await version(page)).toBe(V1);

  // "Later" clears it away (on phones it covers the top buttons); it comes back on the next visit
  await banner(page).getByRole('button', { name: 'Later' }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByLabel('Passphrase', { exact: true })).toHaveValue('half typed');
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await reload(page).click();
  await expect.poll(() => version(page).catch(() => null)).toBe(V2);
});

test('with two tabs open, only the tab where Reload was pressed reloads; the other is offered it', async ({ page, context }) => {
  await fresh(page);
  await installed(page);
  const other = await context.newPage();
  await other.goto('/');
  await start(other).click();
  await other.getByLabel('Passphrase', { exact: true }).fill('half typed');

  serving = V2;
  await page.reload();
  await reload(page).click();
  await expect.poll(() => version(page).catch(() => null)).toBe(V2);

  await expect(banner(other)).toBeVisible();
  await expect(other.getByLabel('Passphrase', { exact: true })).toHaveValue('half typed');
  expect(await version(other)).toBe(V1);
  await reload(other).click(); // Phase 12B: the passphrase being typed would be lost, so it says so first
  await expect(banner(other)).toContainText('Reloading loses what you haven’t saved here.');
  expect(await version(other)).toBe(V1);
  await banner(other).getByRole('button', { name: 'Reload anyway' }).click();
  await expect.poll(() => version(other).catch(() => null)).toBe(V2);
});

test('Settings: Check for updates finds the new version and says it is ready; no false alarm before', async ({ page }) => {
  await fresh(page);
  await installed(page);
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await page.getByRole('link', { name: /Settings/ }).first().click();
  await section(page, 'Privacy & data');
  const check = page.getByRole('button', { name: 'Check for updates' });
  await check.click();
  await expect(page.getByText('You have the latest version.')).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  serving = V2;
  await check.click();
  await expect(banner(page)).toBeVisible();
  await banner(page).getByRole('button', { name: 'Later' }).click();
  await expect(banner(page)).toHaveCount(0);
  await check.click(); // asking again offers it again
  await expect(page.getByText('A new version of Clarity is ready.')).toHaveCount(2); // the banner and the answer
  await reload(page).click();
  await expect.poll(() => version(page).catch(() => null)).toBe(V2);
});
