import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, PASS, toDashboard, addExpense, section } from './helpers';

/** Phase 48 (owner-approved): the unlock page under Daybreak's sky, and the sample data from it. Real vault, real cryptography. */
const SHOTS = process.env.SHOTS_DIR;
const field = (p: Page) => p.getByLabel('Passphrase', { exact: true });
const title = (p: Page) => p.getByRole('heading', { name: 'Unlock Clarity' });
const orb = (p: Page) => p.locator('.lk-orb').evaluate((e) => getComputedStyle(e).backgroundImage);

/** A vault with one purchase of its own, locked. */
async function locked(page: Page) {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await addExpense(page, '12.34', 'My own shop');
  await expect(page.locator('.toast')).toContainText('My own shop');
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(title(page)).toBeVisible();
  // the message about it went with the lock: nothing of the data is left on the screen
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 500 });
  await expect(page.locator('body')).not.toContainText('My own shop');
}
/** Everything kept on this device, as stored. */
const stored = (p: Page) => p.evaluate(async () => {
  const out: Record<string, unknown> = {};
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    for (const t of db.objectStoreNames) {
      out[`${name}/${t}`] = await new Promise((ok, no) => { const r = db.transaction(t).objectStore(t).getAll(); r.onsuccess = () => ok(JSON.stringify(r.result, (_, v) => (v instanceof ArrayBuffer ? [...new Uint8Array(v)] : ArrayBuffer.isView(v) ? [...(v as Uint8Array)] : v))); r.onerror = () => no(r.error); });
    }
    db.close();
  }
  return { out, local: JSON.stringify({ ...localStorage }) };
});

test('light and dark follow the device: a sun by day, a moon by night; the browser’s bar has the sky’s own colour', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const got: string[] = [];
  page.on('response', (x) => { const m = /unlock-(sun|moon)/.exec(x.url()); if (m && !got.includes(`${m[1]} ${x.status()}`)) got.push(`${m[1]} ${x.status()}`); });
  await page.emulateMedia({ colorScheme: 'light' });
  await locked(page);
  await page.reload(); // a fresh page, as when the app is opened
  await expect(title(page)).toBeVisible();
  const bar = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].filter((m) => !m.media || matchMedia(m.media).matches).map((m) => m.content.toUpperCase()));
  const base = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim().toUpperCase());
  expect(await orb(page)).toContain('unlock-sun');
  expect(await bar()).toEqual([await base()]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await orb(page)).toContain('unlock-moon');
  expect(await bar()).toEqual([await base()]);
  expect(await base()).toBe('#0D1030');
  await expect.poll(() => got.sort()).toEqual(['moon 200', 'sun 200']); // each only when it is needed, both there
  expect(await page.locator('.lk-ground').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  const box = (await page.locator('.lk-sky').boundingBox())!;
  expect(box.width).toBe(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test('a tab that was open keeps the chosen appearance on the unlock page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await page.getByRole('link', { name: /Settings/ }).first().click();
  await section(page, 'Preferences');
  await page.getByRole('button', { name: 'Dark', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(title(page)).toBeVisible();
  expect(await orb(page)).toContain('unlock-moon');
});

test('the sample data opens from the unlock page and changes nothing that is stored; Exit demo comes back to it', async ({ page }) => {
  await locked(page);
  const before = await stored(page);
  expect(Object.keys(before.out).length).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.locator('.demo-banner')).toContainText('Nothing is saved.');
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  // a purchase in the example stays in the example
  await addExpense(page, '99', 'Only an example');
  await page.getByRole('link', { name: 'Transactions' }).first().click();
  await expect(page.getByText('Only an example').first()).toBeVisible();
  await expect(page.getByText('My own shop')).toHaveCount(0);
  // what could reach the data behind it is off, and there is nothing to lock
  await expect(page.getByRole('button', { name: 'Lock', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: /Settings/ }).first().click();
  await section(page, 'Security');
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeDisabled();
  await section(page, 'Backup & export');
  await expect(page.getByRole('button', { name: 'Restore', exact: true })).toBeDisabled();
  await section(page, 'Privacy & data');
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Exit demo' }).click();
  await expect(title(page)).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Only an example');
  expect(await stored(page)).toEqual(before);
  await field(page).fill(PASS);
  await field(page).press('Enter');
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  await page.getByRole('link', { name: 'Transactions' }).first().click();
  await expect(page.getByText('My own shop').first()).toBeVisible();
  await expect(page.getByText('Only an example')).toHaveCount(0);
});

test('without data on the device, Exit demo leads to the starter page as before', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.getByRole('button', { name: 'Exit demo' }).click();
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
});

test('the sun rises once and holds nothing up; with less motion it is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await locked(page);
  const a = await page.locator('.lk-orb').evaluate((e) => { const x = document.querySelector('.lk-orb')!.getAnimations()[0] ?? null; return { name: getComputedStyle(e).animationName, count: getComputedStyle(e).animationIterationCount, end: x ? Number(x.effect!.getComputedTiming().endTime) : 900 }; });
  expect(a).toEqual({ name: 'lk-rise', count: '1', end: 900 });
  await expect(field(page)).toBeFocused(); // from the first moment
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('.lk-orb').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
});

for (const [name, width, height, scheme, es] of [['light', 390, 844, 'light', false], ['dark', 390, 844, 'dark', false], ['small-es', 320, 568, 'light', true], ['small-es-dark', 320, 640, 'dark', true], ['desktop', 1280, 800, 'light', false], ['desktop-dark', 1440, 900, 'dark', false]] as const) {
  test(`fits and reads: ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await locked(page);
    if (es) await page.evaluate(() => localStorage.setItem('clarity.language', 'es'));
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.getByRole('heading', { name: es ? 'Desbloquear Clarity' : 'Unlock Clarity' })).toBeVisible();
    if (es) await expect(page.getByTestId('lock-demo')).toHaveText('Explorar datos de ejemplo');
    const check = async (view: string) => {
      await page.waitForTimeout(120);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/48-${name}-${view}.png`, fullPage: true });
      const m = await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('.lk button, .lk input, .lk h1, .lk p')].filter((e) => e.offsetParent && !e.classList.contains('sr-only') && !(e instanceof HTMLInputElement && e.type === 'radio'));
        return { side: document.documentElement.scrollWidth - innerWidth, out: all.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5; }).length,
          low: all.filter((e) => e.matches('button') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent), text: Math.min(...all.filter((e) => e.textContent!.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize))) };
      });
      expect(m).toMatchObject({ side: 0, out: 0, low: [] });
      expect(m.text).toBeGreaterThanOrEqual(13);
    };
    await check('unlock');
    await page.getByRole('checkbox').check();
    await page.locator('.auth-primary').click(); // empty: the error
    await check('error');
    await page.locator('.auth-secondary .auth-link').click();
    await check('key');
    await page.locator('.auth-secondary .auth-link').click();
    await page.getByRole('button', { name: es ? '¿Olvidaste tu frase de contraseña?' : 'Forgot your passphrase?' }).click();
    await check('help');
  });
}
