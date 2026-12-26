import { expect, test, type Page } from '@playwright/test';
import { openFullForm, startOver } from './helpers';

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
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('fonts (Phase 16, owner: BoardUI restyle; was Phase 12B Nunito): Inter for text and numbers', async ({ page }) => {
  await sample(page);
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Inter Variable"/);
  expect(await page.getByTestId('safe-to-spend').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Inter Variable"/);
  expect(await page.getByTestId('safe-to-spend').locator('.money').first().evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"Inter Variable"/); // numbers too
  expect(await page.getByTestId('safe-to-spend').locator('.money').first().evaluate((e) => getComputedStyle(e).fontVariantNumeric)).toBe('tabular-nums');
  // the face actually loads (no CSP block)
  expect(await page.evaluate(async () => (await document.fonts.load('16px "Inter Variable"', 'Ab1234')).length)).toBe(1);
});

test('Add Transaction: Today is chosen; Tomorrow fills in the next day; the date field still takes any date', async ({ page }) => {
  await sample(page, 390);
  await openFullForm(page, () => page.locator('.appbar').getByRole('button', { name: 'Add Transaction' }).click());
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

test('lists (Phase 24): on phones each Transactions row leads with its category’s icon in its colour; its date and category follow the name', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/transactions');
  const row = page.locator('main').getByRole('button', { name: /Whole Foods/ }).first();
  await expect(row.locator('.nx-day')).toHaveCount(0);
  await expect(row.locator('.tx-when')).toBeVisible();
  await expect(row.locator('.tx-when')).toContainText('Nov 12');
  await expect(row.locator('.cat-icon')).toBeVisible();
  await expect(row.locator('.h12-pill')).toHaveText('Groceries');
  expect(await row.locator('.cat-icon').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(47, 107, 240)'); // Groceries --cat-1 #2F6BF0
});

test('Settings on phones: one list in three groups, each row with its state (Phase 37); each opens its section', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/settings');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(nav.locator('.nav-item .lbl')).toHaveText(['Accounts', 'Household', 'Categories', 'Preferences', 'Security', 'Backup & export', 'Import history', 'Privacy & data']); // Phase 19b: Household after Accounts
  await expect(nav.getByRole('group')).toHaveCount(3);
  await expect(page.getByTestId('set-status-accounts')).toHaveText('3 accounts');
  const xs = await nav.getByRole('link').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x)));
  expect(new Set(xs).size).toBe(1); // one column
  await nav.getByRole('link', { name: 'Backup & export' }).click();
  await expect(page.locator('#backup')).toBeInViewport();
  await expect(nav).toBeHidden();
});

test('headlines fit narrow phones (13.5 vw, at most 52 px) with no sideways scroll on the statement screens', async ({ page }) => {
  for (const w of [320, 375, 390]) {
    await sample(page, w);
    for (const path of ['/', '/transactions', '/budget', '/planning', '/insights']) {
      await go(page, path);
      await expect(page.locator('main h1')).toHaveCount(1);
      expect(await noSideways(page), `${w}px ${path}`).toBeLessThanOrEqual(0);
      // and no headline digit is cut off once the layout has settled (the row clips only during a resize)
      await page.waitForTimeout(150);
      const cut = await page.locator('.statement .v, .t-hero').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > (e.closest('.statement, .sts') ?? document.body).getBoundingClientRect().right + 1).map((e) => e.textContent));
      expect(cut, `${w}px ${path}`).toEqual([]);
    }
    await go(page, '/budget');
    expect(await page.getByTestId('budget-left').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(Math.min(52, w * 0.135), 1);
  }
});

test('a seven-figure amount (Spending $1,236,291.62) is shown whole at 320 px (the lines wrap when they must)', async ({ page }) => {
  await sample(page, 1280);
  await openFullForm(page);
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  await dlg.getByTestId('amount').fill('1234567.89');
  await dlg.getByTestId('merchant').fill('Big purchase');
  await dlg.getByTestId('save-tx').click();
  await expect(dlg).toHaveCount(0);
  await go(page, '/transactions');
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(page.getByTestId('tx-spending')).toHaveText('$1,236,291.62'); // November's sample spending $1,723.73 + $1,234,567.89
  const lead = page.locator('.statement .v.lead');
  await expect(lead).toHaveText('−$1,234,431.62'); // $1,860.00 − $1,236,291.62
  await page.waitForTimeout(150);
  expect(await lead.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(18); // the same size at every length
  expect(await lead.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  for (const sel of ['.v.lead', '[data-testid="tx-spending"]']) {
    const [l, card] = [(await page.locator('.statement').locator(sel).boundingBox())!, (await page.locator('.statement').first().boundingBox())!];
    expect(l.x).toBeGreaterThanOrEqual(card.x - 0.5);
    expect(l.x + l.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
  }
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});
