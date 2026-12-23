import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Dialog, type Page } from '@playwright/test';
import { createAccount, MemoryAdapter, onboard as onboardOps, WorkspaceStore, addTransaction, type Op } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { fresh, onboard, PASS, TODAY, toDashboard, openFullForm } from './helpers';

/**
 * Phase 12B: overlapping changes and unsaved work on the website. An overlap is made by holding the page's own
 * encryption (a save under way) or decryption (another tab's data being read in) and letting go afterwards, never by
 * waiting. What was saved is read by unlocking in a new tab. Chromium only: nothing here speaks for Safari or an iPhone.
 */
const here = dirname(fileURLToPath(import.meta.url));
const go = (p: Page, path: string) => p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const reserve = (p: Page) => p.getByLabel('Minimum cash reserve', { exact: true }).first();
const look = (p: Page, name: 'Dark' | 'Light') => p.locator('#preferences').getByRole('button', { name, exact: true });
type Gate = { hold: null | 'encrypt' | 'decrypt'; stopped: boolean; go: () => void };
const gate = (p: Page) => ({
  hold: (what: 'encrypt' | 'decrypt') => p.evaluate((w) => { const g = (window as unknown as { gate: Gate }).gate; g.hold = w; g.stopped = false; }, what),
  reached: () => p.waitForFunction(() => (window as unknown as { gate: Gate }).gate.stopped),
  release: () => p.evaluate(() => (window as unknown as { gate: Gate }).gate.go()),
});
async function open(c: BrowserContext, opts: { noMessages?: boolean } = {}): Promise<Page> {
  const p = await c.newPage();
  await p.addInitScript((noMessages) => {
    if (noMessages) delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel;
    let let_go = () => {};
    let open_ = Promise.resolve();
    const g: Gate = { hold: null, stopped: false, go: () => { g.hold = null; let_go(); } };
    (window as unknown as { gate: Gate }).gate = g;
    for (const name of ['encrypt', 'decrypt'] as const) {
      const real = crypto.subtle[name].bind(crypto.subtle) as (...a: unknown[]) => Promise<ArrayBuffer>;
      Object.defineProperty(crypto.subtle, name, { value: async (...a: unknown[]) => {
        if (g.hold === name) {
          if (!g.stopped) { g.stopped = true; open_ = new Promise<void>((r) => { let_go = r; }); }
          await open_;
        }
        return real(...a);
      } });
    }
  }, !!opts.noMessages);
  await p.clock.setFixedTime(TODAY);
  await p.goto('/');
  return p;
}
async function unlock(p: Page) {
  await p.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: 30_000 });
}
const files = new Map<number, string>();
/** A backup with `n` made-up transactions. */
async function backupOf(n: number): Promise<string> {
  const done = files.get(n);
  if (done) return done;
  const now = TODAY.getTime();
  const { store } = await WorkspaceStore.create(new MemoryAdapter(), createWebCryptoProvider(globalThis.crypto), PASS, { withRecoveryKey: false, now });
  await store.apply(onboardOps(store.ctx(now, '2026-09-03'), { checkingBalanceCents: 120_000 }));
  await store.apply(createAccount(store.ctx(now, '2026-09-03'), { name: 'Savings', type: 'savings', currentBalanceCents: 5_000 }).ops);
  const { ops } = addTransaction(store.ctx(now, '2026-09-03'), { kind: 'expense', accountId: store.data.accounts[0]!.id, amountCents: 100, date: '2026-09-02', merchant: 'Shop' } as never) as unknown as { ops: Op[] };
  const one = ops.find((o) => o.table === 'transactions') as Extract<Op, { t: 'put'; table: 'transactions' }>;
  await store.apply(Array.from({ length: n }, (_, i) => ({ ...one, value: { ...one.value, id: `t${i}`, merchant: `Shop ${i}` } })) as Op[]);
  const { text } = await store.makeBackupFile('web', now);
  files.set(n, text);
  return text;
}
async function restored(c: BrowserContext, n: number, opts: { noMessages?: boolean } = {}): Promise<Page> {
  const text = await backupOf(n);
  const p = await open(c, opts);
  await p.getByRole('button', { name: /Restore/ }).first().click();
  const chooser = p.waitForEvent('filechooser');
  await p.getByRole('button', { name: /Choose backup file/ }).click();
  await (await chooser).setFiles({ name: 'b.claritybackup', mimeType: 'application/json', buffer: Buffer.from(text) });
  await p.getByLabel('Passphrase used when the backup was made').fill(PASS);
  await p.locator('button[type=submit]').click();
  await expect(p.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: 30_000 });
  return p;
}
/** What is really stored: read by a tab that starts from nothing. */
async function stored(c: BrowserContext): Promise<{ reserve: string; dark: boolean }> {
  const p = await open(c);
  await unlock(p);
  await go(p, '/settings#preferences');
  const r = { reserve: await reserve(p).inputValue(), dark: (await look(p, 'Dark').getAttribute('aria-pressed')) === 'true' };
  await p.close();
  return r;
}
const notice = (p: Page) => p.locator('.toast-host');

test.describe('two changes close together', () => {
  for (const how of ['mouse', 'touch'] as const) {
    for (const n of [20, 3000]) {
      test(`the reserve, then the appearance before it is saved: both are kept (${how}, ${n} transactions)`, async ({ browser, baseURL }) => {
        const c = await browser.newContext({ baseURL, viewport: { width: how === 'touch' ? 390 : 1280, height: 850 }, hasTouch: how === 'touch', isMobile: how === 'touch' });
        const p = await restored(c, n);
        await go(p, '/settings#preferences');
        await reserve(p).fill('500');
        const b = look(p, 'Dark');
        await b.scrollIntoViewIfNeeded();
        await gate(p).hold('encrypt');
        await (how === 'touch' ? b.tap() : b.click()); // leaving the field saves the reserve; the press itself is the second change
        await gate(p).reached();
        await gate(p).release();
        await expect(b).toHaveAttribute('aria-pressed', 'true');
        await expect(reserve(p)).toHaveValue('500.00');
        expect(await stored(c)).toEqual({ reserve: '500.00', dark: true });
        await c.close();
      });
    }
  }

  for (const n of [20, 3000]) {
    test(`a press while another tab’s change is being read in is refused and said; pressed again, both are kept (${n} transactions)`, async ({ browser, baseURL }) => {
      const c = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });
      const other = await restored(c, n);
      const p = await open(c, { noMessages: true });
      await unlock(p);
      await go(p, '/settings#preferences');
      await go(other, '/settings#preferences');
      await reserve(other).fill('700');
      await reserve(other).blur();
      await expect.poll(async () => (await stored(c)).reserve).toBe('700.00');
      await gate(p).hold('decrypt');
      await p.evaluate(() => window.dispatchEvent(new Event('focus')));
      await gate(p).reached();
      await look(p, 'Dark').click(); // decided while the old reserve was still on screen
      await gate(p).release();
      await expect(notice(p)).toContainText('this change was not saved');
      await expect(reserve(p)).toHaveValue('700.00');
      expect(await stored(c)).toEqual({ reserve: '700.00', dark: false });
      await look(p, 'Dark').click();
      await expect(look(p, 'Dark')).toHaveAttribute('aria-pressed', 'true');
      expect(await stored(c)).toEqual({ reserve: '700.00', dark: true });
      await c.close();
    });
  }

  test('a reserve typed here while another tab saved a different one: refused, the typed amount stays with the reason', async ({ browser, baseURL }) => {
    const c = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });
    const other = await restored(c, 20);
    const p = await open(c, { noMessages: true });
    await unlock(p);
    await go(p, '/settings#preferences');
    await reserve(p).fill('300');
    await go(other, '/settings#preferences');
    await reserve(other).fill('700');
    await reserve(other).blur();
    await expect.poll(async () => (await stored(c)).reserve).toBe('700.00');
    await reserve(p).blur();
    await expect(p.locator('#preferences')).toContainText('this change was not saved');
    await expect(reserve(p)).toHaveValue('300');
    expect((await stored(c)).reserve).toBe('700.00');
    await reserve(p).focus();
    await reserve(p).blur(); // seen, and meant
    await expect(p.locator('#preferences')).not.toContainText('this change was not saved');
    expect((await stored(c)).reserve).toBe('300.00');
    await c.close();
  });

  test('Undo pressed while another tab’s change is being read in: refused and said, nothing reverted', async ({ browser, baseURL }) => {
    const c = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });
    const other = await restored(c, 20);
    const p = await open(c, { noMessages: true });
    await unlock(p);
    await go(other, '/transactions');
    await openFullForm(p);
    await p.getByTestId('amount').fill('6.50');
    await p.getByTestId('merchant').fill('Bakery');
    await p.getByTestId('save-tx').click();
    const undo = notice(p).getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await undo.hover(); // the message stays while it is pointed at
    await other.evaluate(() => window.dispatchEvent(new Event('focus')));
await expect(other.getByText('Bakery').first()).toBeVisible();
    await go(other, '/settings#preferences');
    await reserve(other).fill('700');
    await reserve(other).blur();
    await expect(reserve(other)).toHaveValue('700.00');
    await gate(p).hold('decrypt');
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await gate(p).reached();
    await undo.click();
    await gate(p).release();
    await expect(notice(p)).toContainText('can’t be undone any more');
    expect((await stored(c)).reserve).toBe('700.00');
    await go(p, '/transactions');
    await expect(p.getByText('Bakery').first()).toBeVisible();
    await c.close();
  });
});

// ─── leaving with unsaved work ───
/** Asks the page to reload. 'asked': the browser asked and the answer was to stay, so the page is still the same one. */
async function reload(p: Page): Promise<'asked' | 'reloaded'> {
  await p.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  let type = '';
  const r = await new Promise<'asked' | 'reloaded'>((done) => {
    const onDialog = async (d: Dialog) => { type = d.type(); await d.dismiss(); end('asked'); };
    const onLoad = () => end('reloaded');
    const end = (x: 'asked' | 'reloaded') => { p.off('dialog', onDialog); p.off('load', onLoad); done(x); };
    p.on('dialog', onDialog);
    p.on('load', onLoad);
    void p.evaluate(() => { setTimeout(() => location.reload()); });
  });
  if (r === 'asked') expect(type).toBe('beforeunload');
  expect(await p.evaluate(() => (window as unknown as { same?: boolean }).same === true)).toBe(r === 'asked');
  return r;
}
/** Answers the next question and returns its text. */
const answer = (p: Page, yes: boolean) => p.waitForEvent('dialog').then(async (d) => { const m = d.message(); await (yes ? d.accept() : d.dismiss()); return m; });
async function start(p: Page) { await fresh(p); await onboard(p); await toDashboard(p); }
const newVersion = (p: Page) => p.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 2; i++) navigator.serviceWorker.dispatchEvent(new Event('controllerchange')); });

test.describe('unsaved work', () => {
  test('What if: a reload, a link and Back ask first; Stay keeps the change, leaving goes; without changes nothing asks', async ({ page }) => {
    await start(page);
    await page.locator('a[href="/planning"]:visible').first().click();
    await page.getByRole('link', { name: /What if/ }).or(page.getByRole('button', { name: /What if/ })).first().click();
    await expect(page.getByTestId('whatif')).toBeVisible();
    await page.getByTestId('whatif-add').click();
    await page.getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill('100');
    await page.getByTestId('whatif-label').fill('Shoes');
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);

    expect(await reload(page)).toBe('asked');
    let asked = answer(page, false);
    await page.locator('a[href="/budget"]:visible').first().click();
    expect(await asked).toMatch(/Discard/i);
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    asked = answer(page, false);
    await page.evaluate(() => { setTimeout(() => history.back()); });
    await asked;
    await expect(page).toHaveURL(/\/what-if$/);
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    asked = answer(page, true);
    await page.evaluate(() => { setTimeout(() => history.back()); }); // still one step back, not two
    await asked;
    await expect(page).toHaveURL(/\/planning$/);

    let questions = 0;
    page.on('dialog', (d) => { questions++; void d.accept(); });
    await page.goForward();
    await expect(page.getByTestId('whatif')).toBeVisible();
    await expect(page.getByTestId('whatif-card')).toHaveCount(0);
    await page.locator('a[href="/budget"]:visible').first().click();
    await expect(page).toHaveURL(/\/budget$/);
    expect(questions).toBe(0);
  });

  test('What if: the update message says what a reload would lose, and “Reload anyway” is not asked twice', async ({ page }) => {
    await start(page);
    await go(page, '/what-if');
    await page.getByTestId('whatif-add').click();
    await page.getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill('100');
    await page.getByTestId('whatif-label').fill('Shoes');
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await newVersion(page);
    const banner = page.getByTestId('update-banner');
    await banner.getByRole('button', { name: 'Reload' }).click();
    await expect(banner).toContainText('Reloading loses what you haven’t saved here.');
    let questions = 0;
    page.on('dialog', (d) => { questions++; void d.accept(); });
    const loaded = page.waitForEvent('load');
    await banner.getByRole('button', { name: 'Reload anyway' }).click();
    await loaded;
    expect(questions).toBe(0);
  });

  test('First-time setup: asks from the passphrase to the last step, and not before or after', async ({ page }) => {
    await fresh(page);
    await page.getByRole('button', { name: 'Get started' }).click();
    expect(await reload(page)).toBe('reloaded');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    expect(await reload(page)).toBe('asked');
    await page.getByLabel('Confirm passphrase').fill(PASS);
    await page.getByRole('button', { name: 'Continue' }).click();
    const key = (await page.getByTestId('recovery-key').textContent())!;
    expect(await reload(page)).toBe('asked'); // the key is shown only once
    await expect(page.getByTestId('recovery-key')).toHaveText(key);
    await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
    await page.getByRole('button', { name: "I've saved it" }).click();
    await page.getByLabel('Current checking balance').fill('1200');
    expect(await reload(page)).toBe('asked');
    await page.getByRole('button', { name: 'Continue' }).click();
    await newVersion(page);
    await page.getByTestId('update-banner').getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByTestId('update-banner')).toContainText('Reloading loses what you haven’t saved here.');
    await page.getByTestId('update-banner').getByRole('button', { name: 'Later' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    expect(await reload(page)).toBe('asked');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByTestId('overview-month-end')).toBeVisible();
    expect(await reload(page)).toBe('reloaded');
  });

  test('a statement being reviewed asks before a link or a reload', async ({ page }) => {
    await start(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles(join(here, 'statement.csv'));
    await expect(page.locator('[data-unsaved="page"]')).toHaveCount(1);
    expect(await reload(page)).toBe('asked');
    const asked = answer(page, false);
    await page.locator('a[href="/budget"]:visible').first().click();
    expect(await asked).toBe('Leave this screen? What you haven’t saved here will be lost.');
    await expect(page).toHaveURL(/\/import$/);
  });

  test('categories chosen but not confirmed ask before a link; the same choice put back does not', async ({ page }) => {
    await start(page);
    await go(page, '/import');
    await page.getByTestId('import-file').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from("Date,Description,Amount\n09/03/2026,TRADER JOE'S #552,-64.12\n") });
    await page.getByTestId('date-format').selectOption('MM/DD/YYYY');
    await page.getByTestId('to-review').click();
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toBeVisible();
    await page.locator('a[href="/budget"]:visible').first().click(); // imported: leaving no longer asks
    await expect(page).toHaveURL(/\/budget$/);
    await go(page, '/transactions/review');
    const pick = page.getByTestId('review-row').first().getByRole('combobox');
    const was = await pick.inputValue();
    const other = await pick.locator('option').evaluateAll((os, w) => (os as HTMLOptionElement[]).map((o) => o.value).find((v) => v && v !== w)!, was);
    await pick.selectOption(other);
    const asked = answer(page, false);
    await page.locator('a[href="/budget"]:visible').first().click();
    expect(await asked).toContain('Leave this screen?');
    await expect(pick).toHaveValue(other);
    await pick.selectOption(was);
    await page.locator('a[href="/budget"]:visible').first().click();
    await expect(page).toHaveURL(/\/budget$/);
  });

  test('a form with something typed asks; one only opened, a filter or a saved change does not', async ({ page }) => {
    await start(page);
    await openFullForm(page);
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await reload(page)).toBe('reloaded');
    await unlock(page);
    await openFullForm(page);
    await page.getByTestId('amount').fill('6.50');
    expect(await reload(page)).toBe('asked');
    await page.getByTestId('merchant').fill('Bakery');
    await page.getByTestId('save-tx').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await go(page, '/settings#preferences');
    await reserve(page).fill('500');
    await reserve(page).blur();
    await expect(reserve(page)).toHaveValue('500.00');
    expect(await reload(page)).toBe('reloaded');
    await unlock(page);
    await go(page, '/settings#preferences');
    await expect(reserve(page)).toHaveValue('500.00');
  });

  test('a reserve typed just before pressing Reload in the update message is saved first', async ({ page }) => {
    await start(page);
    await go(page, '/settings#preferences');
    await newVersion(page);
    await reserve(page).fill('500');
    const loaded = page.waitForEvent('load');
    await page.getByTestId('update-banner').getByRole('button', { name: 'Reload' }).click();
    await loaded;
    await unlock(page);
    await go(page, '/settings#preferences');
    await expect(reserve(page)).toHaveValue('500.00');
  });

  test('a reload while a change is still being written asks', async ({ context }) => {
    const p = await restored(context, 20);
    await go(p, '/settings#preferences');
    await gate(p).hold('encrypt');
    await look(p, 'Dark').click();
    await gate(p).reached();
    expect(await reload(p)).toBe('asked');
    await gate(p).release();
    await expect(look(p, 'Dark')).toHaveAttribute('aria-pressed', 'true');
    expect(await reload(p)).toBe('reloaded');
  });
});
