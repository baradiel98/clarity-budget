import { expect, test, type Page } from '@playwright/test';
import { DAY, startOver } from './helpers';

/**
 * Phase 13 (owner-approved combined design) in Chromium: Budget's pace card and Transactions' category pills.
 * Hand-checked (sample data, Fri, Nov 13, 2026): even pace $416.00 − $239.25 spent = $176.75 under; October by the
 * 13th $253.25 → $14.00 less.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

test('Budget › this month’s pace: chart, flag and sentence before the budgets; not shown for a past month', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const card = page.getByTestId('budget-pace');
  await expect(card.getByRole('heading', { name: 'This month’s pace' })).toBeVisible();
  await expect(card.getByRole('img', { name: 'This month’s pace: $176.75 under an even pace. $14.00 less than October by the 13th.', exact: true })).toBeVisible();
  await expect(card.getByTestId('pace-flag')).toHaveText('$176.75 under');
  await expect(card.getByTestId('budget-pace-line')).toHaveText('$176.75 under an even pace. $14.00 less than October by the 13th.');
  const [p, b] = [(await card.boundingBox())!, (await page.locator('[aria-labelledby="h-budgeted"]').boundingBox())!];
  expect(p.y).toBeLessThan(b.y);
  // the summary bar and its Today mark stay (phase10c)
  await expect(page.getByTestId('budget-today')).toHaveAttribute('style', /left: 43%/);
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByTestId('budget-pace')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('Transactions › the category as a dot and its name on phones and in the desktop table', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const pill = page.locator('.tx-l2 .h12-pill').first();
  await expect(pill).toBeVisible();
  expect(await pill.evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.second); // the quiet second line; the colour is on the dot
  expect(await pill.evaluate((e) => getComputedStyle(e, '::before').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await pill.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)'); // Phase 17: a dot and the name, no filled pill
  await page.setViewportSize({ width: 1440, height: 900 });
  const cell = page.locator('table.data td.col-cat .h12-pill').filter({ hasText: 'Groceries' }).first();
  await expect(cell).toBeVisible();
  expect(await cell.evaluate((e) => getComputedStyle(e, '::before').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});
