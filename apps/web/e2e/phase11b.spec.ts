import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, PASS, TODAY, toDashboard, openFullForm } from './helpers';

/**
 * Phase 11B: the four defects verified in the Phase 11A audit, and the iPhone guidance. Chromium only: nothing here says
 * anything about Safari or a real iPhone.
 */
const here = dirname(fileURLToPath(import.meta.url));
const go = (p: Page, path: string) => p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const sts = (p: Page) => p.getByTestId('safe-to-spend');
async function unlock(p: Page) {
  await p.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
async function tab(context: BrowserContext, opts: { noMessages?: boolean } = {}): Promise<Page> {
  const p = await context.newPage();
  if (opts.noMessages) await p.addInitScript(() => { delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel; });
  await p.clock.setFixedTime(TODAY);
  await p.goto('/');
  return p;
}
/** What the browser tells a page when it is brought back to the front. */
const toFront = async (p: Page) => { await p.bringToFront(); await p.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); }); };
async function start(page: Page) {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await expect(sts(page)).toHaveText('$1,200.00');
}

test.describe('1. backup: never reported as saved when it may not be', () => {
  const backup = (p: Page) => p.getByTestId('backup-btn');
  const pending = (p: Page) => p.getByTestId('backup-check');
  const reminder = 'You have not made a backup yet.';
  async function atBackup(page: Page) {
    await start(page);
    await addExpense(page, '45.10', 'Corner Shop');
    await expect(page.getByText(reminder)).toBeVisible();
    await go(page, '/settings#backup');
    await expect(page.getByText('No backup yet.')).toBeVisible();
  }
  /** Nothing recorded: Settings still says there is no backup, and Home still reminds. */
  async function notRecorded(page: Page) {
    await expect(page.getByText(/saved to your downloads/)).toHaveCount(0);
    await expect(page.getByText('No backup yet.')).toBeVisible();
    await expect(backup(page)).toBeEnabled();
    await go(page, '/');
    await expect(page.getByText(reminder)).toBeVisible();
  }

  test('a started download is not a saved backup: it is recorded only once the person has the file', async ({ page }) => {
    await atBackup(page);
    const dl = page.waitForEvent('download');
    await backup(page).click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^clarity-\d{4}-\d{2}-\d{2}\.claritybackup$/);
    expect(readFileSync(await d.path(), 'utf8')).toContain('"format":"clarity-backup"');
    await expect(pending(page)).toContainText(d.suggestedFilename());
    await expect(pending(page)).toContainText('can’t see whether the file was saved');
    await expect(page.getByText('No backup yet.')).toBeVisible();
    await expect(page.getByText(/saved to your downloads/)).toHaveCount(0);
    await pending(page).getByRole('button', { name: 'I have the file' }).click();
    await expect(pending(page)).toHaveCount(0);
    await expect(page.locator('#backup').getByText(/Last backup /)).toBeVisible();
    await go(page, '/');
    await expect(sts(page)).toHaveText('$1,154.90'); // 1,200 − 45.10
    await expect(page.getByText(reminder)).toHaveCount(0);
  });

  test('a blocked download (the browser saves nothing and says nothing) is not recorded', async ({ page }) => {
    await page.addInitScript(() => { const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) o.call(this); }; });
    await atBackup(page);
    await backup(page).click();
    await page.waitForTimeout(1200);
    await notRecorded(page);
  });

  test('a cancelled download: "It didn’t save" records nothing, says so, and the button works again', async ({ page }) => {
    await atBackup(page);
    const first = page.waitForEvent('download');
    await backup(page).click();
    await (await first).cancel();
    await pending(page).getByRole('button', { name: 'It didn’t save' }).click();
    await expect(page.getByTestId('backup-problem')).toContainText('Nothing was recorded');
    await expect(page.getByText('No backup yet.')).toBeVisible();
    const again = page.waitForEvent('download');
    await backup(page).click();
    expect(readFileSync(await (await again).path(), 'utf8')).toContain('"format":"clarity-backup"');
    await expect(page.getByTestId('backup-problem')).toHaveCount(0);
    await pending(page).getByRole('button', { name: 'I have the file' }).click();
    await expect(page.locator('#backup').getByText(/Last backup /)).toBeVisible();
  });

  test('a browser that can’t download files is told apart: a clear message, nothing recorded', async ({ page }) => {
    await atBackup(page);
    await page.evaluate(() => { delete (HTMLAnchorElement.prototype as unknown as { download?: string }).download; });
    await backup(page).click();
    await expect(page.getByTestId('backup-problem')).toContainText('This browser can’t download files from Clarity');
    await notRecorded(page);
  });

  test('a download that fails to start: a clear message, nothing recorded, and it can be tried again', async ({ page }) => {
    await atBackup(page);
    await page.evaluate(() => { const o = URL.createObjectURL; URL.createObjectURL = () => { URL.createObjectURL = o; throw new Error('blocked'); }; });
    await backup(page).click();
    await expect(page.getByTestId('backup-problem')).toContainText('The download couldn’t start');
    await expect(page.getByText('No backup yet.')).toBeVisible();
    await expect(backup(page)).toBeEnabled();
    const dl = page.waitForEvent('download');
    await backup(page).click();
    await dl;
    await expect(pending(page)).toBeVisible();
  });
});

test.describe('2. another tab’s change is never shown as current', () => {
  for (const noMessages of [false, true]) {
    test(`the other tab shows the new Safe to Spend when it comes to the front${noMessages ? ' (no messages between tabs)' : ''}`, async ({ page, context }) => {
      await start(page);
      const b = await tab(context, { noMessages });
      await unlock(b);
      await expect(sts(b)).toHaveText('$1,200.00');
      await page.bringToFront();
      await addExpense(page, '45.10', 'Corner Shop');
      await expect(sts(page)).toHaveText('$1,154.90');
      await toFront(b);
      await expect(sts(b)).toHaveText('$1,154.90');
      // and back the other way: b saves on top of the newest data, the first tab follows
      await addExpense(b, '100.00', 'Hardware store');
      await expect(sts(b)).toHaveText('$1,054.90'); // 1,200 − 45.10 − 100
      await toFront(page);
      await expect(sts(page)).toHaveText('$1,054.90');
      await go(page, '/transactions');
      await expect(page.getByText('Corner Shop').first()).toBeVisible();
      await expect(page.getByText('Hardware store').first()).toBeVisible();
    });
  }

  test('both tabs on screen at once: the other follows by itself, with no click', async ({ page, context }) => {
    await start(page);
    const b = await tab(context);
    await unlock(b);
    await addExpense(page, '45.10', 'Corner Shop');
    await expect(sts(b)).toHaveText('$1,154.90');
  });

  test('with a form open, it says the numbers are out of date, keeps the typing, and still refuses the outdated save', async ({ page, context }) => {
    await start(page);
    const b = await tab(context);
    await unlock(b);
    await openFullForm(b);
    await b.getByTestId('amount').fill('77.77');
    await b.getByTestId('merchant').fill('Half typed');
    await page.bringToFront();
    await addExpense(page, '45.10', 'Corner Shop');
    await toFront(b);
    const notice = b.getByTestId('behind-banner');
    await expect(notice).toContainText('out of date');
    await expect(b.getByTestId('amount')).toHaveValue('77.77');
    await b.getByTestId('save-tx').click();
    await expect(b.getByRole('dialog')).toContainText('this change was not saved');
    await expect(sts(page)).toHaveText('$1,154.90'); // nothing written by the outdated tab
    await b.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(notice).toHaveCount(0);
    await expect(sts(b)).toHaveText('$1,154.90');
  });

  test('"Show latest" closes the outdated form and shows the newest numbers; closing the form does the same', async ({ page, context }) => {
    await start(page);
    const b = await tab(context);
    await unlock(b);
    await openFullForm(b);
    await b.getByTestId('amount').fill('77.77');
    await addExpense(page, '45.10', 'Corner Shop');
    await b.getByTestId('behind-banner').getByRole('button', { name: 'Show latest' }).click();
    await expect(b.getByRole('dialog')).toHaveCount(0);
    await expect(sts(b)).toHaveText('$1,154.90');
    await expect(b.getByTestId('behind-banner')).toHaveCount(0);
    await openFullForm(b);
    await b.getByTestId('amount').fill('88.88');
    await addExpense(page, '100.00', 'Hardware store');
    await expect(b.getByTestId('behind-banner')).toBeVisible();
    await b.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(sts(b)).toHaveText('$1,054.90');
    await expect(b.getByTestId('behind-banner')).toHaveCount(0);
  });

  test('Settings: a refreshed tab can’t put back the old reserve just by passing through the field', async ({ page, context }) => {
    await start(page);
    const b = await tab(context);
    await unlock(b);
    await go(b, '/settings#preferences');
    await expect(b.getByLabel('Minimum cash reserve')).toHaveValue('0.00');
    await go(page, '/settings#preferences');
    await page.getByLabel('Minimum cash reserve').fill('300');
    await page.getByLabel('Minimum cash reserve').blur();
    await expect(b.getByLabel('Minimum cash reserve')).toHaveValue('300.00');
    await b.getByLabel('Minimum cash reserve').focus();
    await b.getByLabel('Minimum cash reserve').blur();
    await b.waitForTimeout(500);
    await page.reload();
    await unlock(page);
    await go(page, '/');
    await expect(sts(page)).toHaveText('$900.00'); // 1,200 − 300 reserve
  });
});

test.describe('3. Download backup always finishes', () => {
  test('after another tab saved first: the backup is made from the newest data and can be recorded', async ({ page, context }) => {
    await start(page);
    const b = await tab(context, { noMessages: true });
    await unlock(b);
    await go(page, '/settings#backup');
    await addExpense(b, '45.10', 'Corner Shop');
    const dl = page.waitForEvent('download');
    await page.getByTestId('backup-btn').click();
    const file = await (await dl).path();
    await expect(page.getByTestId('backup-btn')).toBeEnabled();
    await expect(page.getByTestId('backup-btn')).toHaveAttribute('aria-busy', 'false');
    await page.getByTestId('backup-check').getByRole('button', { name: 'I have the file' }).click();
    await expect(page.locator('#backup').getByText(/Last backup /)).toBeVisible();
    // the file holds the other tab's change too
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Restore a backup' });
    const chooser = page.waitForEvent('filechooser');
    await dlg.getByRole('button', { name: 'Choose backup file' }).click();
    await (await chooser).setFiles(file);
    await dlg.getByLabel('Passphrase at the time of the backup').fill(PASS);
    await dlg.getByRole('button', { name: 'Replace data on this device' }).click();
    await expect(dlg).toHaveCount(0);
    await go(page, '/');
    await expect(sts(page)).toHaveText('$1,154.90');
  });

  test('storage that fails while the backup is made: a message, no endless spinner, and trying again works', async ({ page }) => {
    // installed before the app loads (the storage library keeps its own reference), then switched on
    await page.addInitScript(() => { const o = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a: Parameters<typeof o>) { if ((window as unknown as { __lost?: boolean }).__lost) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return o.apply(this, a); }; });
    const lost = (on: boolean) => page.evaluate((v) => { (window as unknown as { __lost?: boolean }).__lost = v; }, on);
    await start(page);
    await go(page, '/settings#backup');
    await lost(true);
    await page.getByTestId('backup-btn').click();
    await expect(page.getByTestId('backup-problem')).toContainText('The backup couldn’t be made');
    await expect(page.getByTestId('backup-btn')).toBeEnabled();
    await lost(false);
    const dl = page.waitForEvent('download');
    await page.getByTestId('backup-btn').click();
    await dl;
    await expect(page.getByTestId('backup-problem')).toHaveCount(0);
  });
});

test.describe('4. statement import after an update in another tab', () => {
  const TYPES: Record<string, string> = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
  const dist = join(here, '../dist');
  let root: string;
  let server: Server;
  let url: string;
  let serving = 'v1';
  /** Never answered (a connection that hangs) while set. */
  let hang = '';
  const replaceIn = (dir: string, from: string, to: string) => {
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      const file = join(dir, f);
      if (!/\.(js|html|css)$/.test(f) || !statSync(file).isFile()) continue;
      const text = readFileSync(file, 'utf8');
      if (text.includes(from)) writeFileSync(file, text.replaceAll(from, to));
    }
  };
  test.beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'clarity-import-'));
    for (const v of ['v1', 'v2']) cpSync(dist, join(root, v), { recursive: true });
    // version 2: a real update whose statement reader changed, so its file has another name (as 24cd3f5 → 27bdff7 did)
    const v2 = join(root, 'v2');
    // (a real build renames every script that names a renamed one; keeping a name would leave the old copy in the cache)
    for (const f of readdirSync(join(v2, 'assets')).filter((x) => x.endsWith('.js'))) {
      const name = f.replace(/\.js$/, '-v2.js');
      renameSync(join(v2, 'assets', f), join(v2, 'assets', name));
      replaceIn(v2, f, name);
    }
    const html = readFileSync(join(v2, 'index.html'), 'utf8');
    writeFileSync(join(v2, 'index.html'), html.replace(/(name="clarity-build" content=")[^"]+/, '$12222222'));
    const sw = readFileSync(join(v2, 'sw.js'), 'utf8');
    writeFileSync(join(v2, 'sw.js'), sw.replace(/(url:"index\.html",revision:")[^"]+/, '$12222222'));
    server = createServer((req, res) => {
      const path = decodeURIComponent(req.url!.split('?')[0]!);
      if (hang && path.includes(hang)) return;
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
  test.beforeEach(() => { serving = 'v1'; hang = ''; });
  test.use({ baseURL: async ({ browserName }, use) => { void browserName; await use(url); } });

  const csv = join(here, 'statement.csv');
  const build = (p: Page) => p.locator('meta[name="clarity-build"]').getAttribute('content').catch(() => null);
  const problem = (p: Page) => p.getByTestId('import-reader-problem');
  /** Version 1 in control of an unlocked tab, as on any visit after the first. */
  async function oldTab(page: Page) {
    await start(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await unlock(page);
  }
  async function updateElsewhere(context: BrowserContext) {
    const other = await tab(context);
    serving = 'v2';
    await other.reload();
    await other.getByTestId('update-banner').getByRole('button', { name: 'Reload' }).click();
    await expect.poll(() => build(other)).toBe('2222222');
    return other;
  }
  async function review(p: Page) {
    await p.getByTestId('date-format').selectOption('MM/DD/YYYY');
    await p.getByTestId('to-review').click();
    await expect(p.getByTestId('import-count')).toHaveText('7 selected');
  }
  const count = async (p: Page, n: number) => { await go(p, '/transactions'); await p.getByLabel('Period').selectOption('all'); await expect(p.locator('table.data tbody tr:not(.group)')).toHaveCount(n); };

  test('Import opened after the switch: a clear message instead of an endless "Reading…"; Reload Clarity fixes it, with no duplicates', async ({ page, context }) => {
    test.setTimeout(90_000);
    await oldTab(page);
    await updateElsewhere(context);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await expect(problem(page)).toContainText('Nothing was imported', { timeout: 20_000 });
    await expect(page.getByText('Reading…')).toHaveCount(0);
    await problem(page).getByRole('button', { name: 'Try again' }).click(); // still missing: told again, never stuck
    await expect(problem(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Reading…')).toHaveCount(0);
    await problem(page).getByRole('button', { name: 'Reload Clarity' }).click();
    await expect.poll(() => build(page)).toBe('2222222');
    await unlock(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await review(page);
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
    await count(page, 7);
    // the same file again: every row is recognised, nothing is added twice
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await page.getByTestId('to-review').click();
    await expect(page.getByTestId('import-count')).toHaveText('0 selected');
  });

  test('the switch happens during the review: the import finishes once, all rows', async ({ page, context }) => {
    test.setTimeout(90_000);
    await oldTab(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await review(page);
    await updateElsewhere(context);
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
    await count(page, 7);
  });

  test('a temporary failure: Try again reads the same file without choosing it again', async ({ page }) => {
    // the reader fails when the page opens and when the file is read, until the test lets it work (Phase 11D: a fixed count of two
    // failures depended on whether the first had arrived when the file was chosen; if not, Try again met the second one)
    await page.addInitScript(() => { const R = window.Worker; const w = window as Window & { readerWorks?: boolean }; window.Worker = function (u: string | URL, o?: WorkerOptions) { return new R(!w.readerWorks && String(u).includes('import.worker') ? '/assets/gone.js' : u, o); } as unknown as typeof Worker; });
    await start(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await problem(page).getByRole('button', { name: 'Try again' }).click({ timeout: 20_000 }); // still failing: the message again, not an endless wait
    await expect(page.getByText('Reading…')).toHaveCount(0);
    await expect(problem(page)).toBeVisible();
    await page.evaluate(() => { (window as Window & { readerWorks?: boolean }).readerWorks = true; });
    await problem(page).getByRole('button', { name: 'Try again' }).click();
    await review(page);
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
    await count(page, 7);
  });

  test('a statement reader that never arrives (the connection hangs) also ends in the message', async ({ page, context }) => {
    test.setTimeout(90_000);
    await context.route('**/import.worker-*', () => new Promise(() => undefined));
    hang = 'import.worker-';
    await start(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(csv);
    await expect(problem(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Reading…')).toHaveCount(0);
  });

  test('the same statement imported in two tabs: the outdated review is refused and adds nothing twice', async ({ page, context }) => {
    test.setTimeout(90_000);
    await start(page);
    const b = await tab(context);
    await unlock(b);
    for (const p of [page, b]) { await go(p, '/import'); await p.getByTestId('import-file').setInputFiles(csv); await review(p); }
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
    await expect(b.getByTestId('behind-banner')).toBeVisible();
    await b.getByTestId('commit-import').click();
    await expect(b.getByRole('alert').filter({ hasText: 'was not saved' })).toBeVisible();
    await b.getByTestId('commit-import').click(); // pressing again must not add them twice either
    await b.waitForTimeout(1500);
    await count(page, 7);
  });
});

test('5. Privacy Center explains the iPhone: Safari, Home Screen, separate data, and checking the backup first', async ({ page }) => {
  await start(page);
  await go(page, '/privacy');
  const box = page.getByTestId('iphone-install');
  await expect(box).toBeVisible();
  await expect(box.getByRole('listitem')).toHaveCount(3);
  await expect(box).toContainText('Open Clarity in Safari');
  await expect(box).toContainText('Add to Home Screen');
  await expect(box).toContainText('may keep separate data');
  await expect(box).toContainText('doesn’t move your data');
  await expect(box).toContainText('backup');
});
