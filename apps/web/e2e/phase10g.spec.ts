import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10G in Chromium (production build, sample data, Fri, Nov 13, 2026): the owner's Moonsight look with iOS
 * conventions. Presentation only (figures are the engine's). Hand-written values:
 *   Schibsted Grotesk for text; numbers in the Apple system face (SF Pro on Apple devices), Inter elsewhere.
 *   Date buttons: Today = 2026-11-13, Tomorrow = 2026-11-14.
 *   Icon squares: Groceries (shopping-basket) = --m3 #1baf7a = rgb(27, 175, 122); Coffee = --m4 #eda100 = rgb(237, 161, 0).
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('fonts (Phase 12B, owner: rounded): Nunito for text and numbers, Inter behind it for symbols such as ≈', async ({ page }) => {
  await sample(page);
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Nunito Variable", "Inter Variable"/);
  expect(await page.getByTestId('safe-to-spend').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Nunito Variable"/);
  expect(await page.getByTestId('safe-to-spend').locator('.money').first().evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Nunito Variable"/); // numbers too
  // both faces actually load (no CSP block): Nunito for letters and digits, Inter for ≈ (outside Nunito's ranges)
  expect(await page.evaluate(async () => (await document.fonts.load('16px "Nunito Variable"', 'Ab1234')).length)).toBe(1);
  expect(await page.evaluate(async () => (await document.fonts.load('16px "Inter Variable"', '≈')).length)).toBe(1);
});

test('Add Transaction: Today is chosen; Tomorrow fills in the next day; the date field still takes any date', async ({ page }) => {
  await sample(page, 390);
  await page.getByRole('navigation', { name: 'Main (compact)' }).getByRole('button', { name: 'Add Transaction' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  const date = dlg.getByLabel('Date');
  await expect(date).toHaveValue('2026-11-13');
  await expect(dlg.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  await dlg.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(date).toHaveValue('2026-11-14');
  await expect(dlg.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dlg.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'false');
  await date.fill('2026-11-02');
  await expect(dlg.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'false');
  await expect(dlg.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'false');
  await dlg.getByRole('button', { name: 'Today' }).click();
  await expect(date).toHaveValue('2026-11-13');
  // the three fit side by side on a phone
  const ys = await Promise.all([dlg.getByRole('button', { name: 'Today' }), dlg.getByRole('button', { name: 'Tomorrow' }), date].map(async (l) => Math.round((await l.boundingBox())!.y)));
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(1);
});

test('lists (Phase 10J): category icons in Transactions sit in a circle of the category colour with a white glyph', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/transactions');
  const groceries = page.locator('main').getByRole('button', { name: /Whole Foods/ }).first().locator('.cat-icon');
  expect(await groceries.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color])).toEqual(['rgb(47, 107, 240)', 'rgb(255, 255, 255)']); // Phase 10J: Groceries --cat-1 #2F6BF0, white glyph
});

test('Settings on phones: the sections are one grouped list (no icon squares, Phase 10H); each opens its section', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/settings');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav.getByRole('link')).toHaveText(['Accounts', 'Categories', 'Preferences', 'Security', 'Backup & export', 'Import history', 'Privacy & data']);
  for (const sq of await nav.locator('.sq').all()) await expect(sq).toBeHidden();
  const xs = await nav.getByRole('link').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x)));
  expect(new Set(xs).size).toBe(1); // one column
  await nav.getByRole('link', { name: 'Backup & export' }).click();
  await expect(page.locator('#backup')).toBeInViewport();
});

test('headlines fit narrow phones (13.5 vw, at most 50 px in the Phase 10I card) with no sideways scroll on the statement screens', async ({ page }) => {
  for (const w of [320, 375, 390]) {
    await sample(page, w);
    for (const path of ['/', '/transactions', '/budget', '/planning', '/insights']) {
      await go(page, path);
      await expect(page.locator('main h1')).toBeVisible();
      expect(await noSideways(page), `${w}px ${path}`).toBeLessThanOrEqual(0);
      // and no headline digit is cut off once the layout has settled (the row clips only during a resize)
      await page.waitForTimeout(150);
      const cut = await page.locator('.statement .v, .t-hero').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > (e.closest('.statement, .sts') ?? document.body).getBoundingClientRect().right + 1).map((e) => e.textContent));
      expect(cut, `${w}px ${path}`).toEqual([]);
    }
    await go(page, '/budget');
    expect(await page.getByTestId('budget-left').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(Math.min(50, w * 0.135), 1);
  }
});

test('a seven-figure amount (Spending $1,236,291.62) is shown whole at 320 px, inside its card (Phase 10I: the pair wraps when it must)', async ({ page }) => {
  await sample(page, 1280);
  await page.keyboard.press('n');
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  await dlg.getByTestId('amount').fill('1234567.89');
  await dlg.getByTestId('merchant').fill('Big purchase');
  await dlg.getByTestId('save-tx').click();
  await expect(dlg).toHaveCount(0);
  await go(page, '/transactions');
  await page.setViewportSize({ width: 320, height: 800 });
  const lead = page.locator('.statement .v.lead');
  await expect(lead).toHaveText('$1,236,291.62'); // November's sample spending $1,723.73 + $1,234,567.89
  await page.waitForTimeout(150);
  expect(await lead.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(22); // Phase 10I: the summary figures are 22 px at every length
  expect(await lead.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  const [l, card] = [(await lead.boundingBox())!, (await page.locator('.statement').first().boundingBox())!];
  expect(l.x).toBeGreaterThanOrEqual(card.x);
  expect(l.x + l.width).toBeLessThanOrEqual(card.x + card.width);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});
