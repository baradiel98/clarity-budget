import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/** The QA review's design findings (D1–D6), in the sample data on its own day. */
const start = async (page: Page) => { await page.clock.setFixedTime(new Date('2026-12-26T15:00:00')); await page.goto('/'); };
async function open(page: Page, path = '/') {
  await start(page);
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dec 26');
  if (path !== '/') await go(page, path);
}
const go = (page: Page, p: string) => page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, p);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const PHONES = [360, 390, 440];

test('D1: the mark is the app’s own sun, and its phone icons are the same size as before', async ({ page, request }) => {
  await start(page);
  await expect(page.locator('.wl-brand img')).toHaveAttribute('src', '/favicon.svg');
  const svg = await (await request.get('/favicon.svg')).text();
  expect(svg).toContain('#FFB340');
  expect(svg).not.toContain('Gradient');
  for (const [f, n] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
    const b = await (await request.get(`/${f}`)).body();
    expect([b.readUInt32BE(16), b.readUInt32BE(20)], f).toEqual([n, n]);
  }
});

for (const locale of ['en-US', 'es-MX']) test.describe(locale, () => {
  test.use({ locale });
  test('D2, D6: real pictures labelled as sample data, the price, and every fact to decide on', async ({ page }) => {
    const es = locale === 'es-MX';
    await start(page);
    await expect(page.getByTestId('welcome-screens')).toContainText(es ? 'Pantallas reales de Clarity, con datos de ejemplo.' : 'Real screens of Clarity, showing sample data.');
    const pics = page.getByTestId('welcome-screens').locator('img');
    await expect(pics).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await pics.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => pics.nth(i).evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(780);
      expect(await pics.nth(i).evaluate((e: HTMLImageElement) => e.currentSrc)).toContain(es ? '-es-' : '-en-');
      expect((await pics.nth(i).getAttribute('alt'))!.length).toBeGreaterThan(30);
    }
    const facts = page.getByTestId('welcome-facts');
    for (const words of es
      ? ['Gratis durante la beta', 'cifrados', 'nadie puede abrirlos', 'no se sincronizan', 'CSV, TSV o TXT', 'eliminar todo', 'todavía está en pruebas']
      : ['Free while in beta', 'encrypted', 'nobody can open it', 'don’t sync', 'CSV, TSV or TXT', 'delete everything', 'doesn’t have its own web address yet']) await expect(facts).toContainText(words);
  });
});

test('D3: each way in says what happens next, to the eye and to a screen reader', async ({ page }) => {
  await start(page);
  for (const [name, says] of [['Get started', 'Make a passphrase, then add your accounts. Free.'], ['Explore sample data', 'A made-up budget. Nothing you do is saved.'], ['Restore a backup', 'Opens a file you saved earlier']] as const) {
    await expect(page.getByText(says)).toBeVisible();
    await expect(page.getByRole('button', { name })).toHaveAccessibleDescription(says);
  }
  await page.getByRole('button', { name: 'Create my passphrase' }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('D3: on a small phone all three ways in and their lines are on the first screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await start(page);
  for (const id of ['#wl-restore-d', '#wl-start-d', '#wl-demo-d']) { const b = (await page.locator(id).boundingBox())!; expect(b.y + b.height, id).toBeLessThanOrEqual(667); }
});

for (const w of PHONES) test(`D4: Home’s first screen has the figure, what it means and the next thing coming (${w}px)`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 844 });
  await open(page);
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$971.23');
  await expect(page.getByTestId('sts-means')).toHaveText('What you can spend after the bills ahead, keeping $200.00 in reserve.');
  const bar = (await page.locator('.tabnav').boundingBox())!.y, row = (await page.locator('.nx-row').first().boundingBox())!;
  expect(row.y + row.height, 'the first upcoming item ends above the bar').toBeLessThanOrEqual(bar);
  const afford = (await page.getByTestId('home-afford').boundingBox())!;
  expect(afford.y).toBeGreaterThan(row.y + row.height);
  expect(afford.height).toBeGreaterThanOrEqual(44);
  expect(await sideways(page)).toBe(0);
});

for (const [size, w] of [['phone', 390], ['desktop', 1280]] as const) test(`D5: 16 rows with the same badge become one line; opened by keyboard it explains and marks them (${size})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 844 });
  await open(page, '/transactions');
  const badges = page.getByTestId('history-only'), early = page.getByTestId('tx-early');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions');
  await expect(early).toHaveCount(0); // December has none
  if (size === 'phone') { await page.getByRole('button', { name: 'Filters' }).click(); }
  await page.locator('select:has(option[value=last])').first().selectOption('last');
  if (size === 'phone') await page.getByRole('button', { name: /^Show \d+/ }).click();
  const line = early.getByRole('button');
  await expect(line).toHaveText('16 of these 17 are from before you added Everyday Checking');
  expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(badges).toHaveCount(0);
  await line.focus();
  await page.keyboard.press('Enter');
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await expect(early).toContainText('Your starting balance already includes them');
  await expect(badges).toHaveCount(16);
  await page.keyboard.press('Enter');
  await expect(badges).toHaveCount(0);
  expect(await sideways(page)).toBe(0);
});

test('D5: a list with only one or two such rows keeps the badge on each', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await open(page, '/transactions');
  await page.locator('select:has(option[value=last])').first().selectOption('last');
  await page.getByLabel('Search transactions').fill('Cinema');
  await expect(page.getByTestId('tx-early')).toHaveCount(0);
  await expect(page.getByTestId('history-only')).toHaveCount(1);
});

test('D5: four estimates in Planning are explained once; each keeps its ≈ and its spoken explanation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T15:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/planning');
  await expect(page.getByTestId('tl-est-note')).toHaveText('≈ marks 4 estimates. They count in these balances; record the real amount when it happens.');
  const items = page.getByTestId('tl-item').filter({ has: page.locator('.approx') });
  await expect(items).toHaveCount(4);
  await expect(items.locator('[data-testid=tl-status]')).toHaveCount(0);
  for (const it of await items.all()) await expect(it).toContainText('Estimated: ');
});
