import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10H in Chromium (production build, sample data, Fri, Nov 13, 2026): the owner-approved native iOS prototype.
 * Hand-checked values:
 *   Home budget: budgeted $960.00, spent in budgeted categories $239.25, left $960.00 − $239.25 = $720.75;
 *   25% spent ($239.25 / $960.00 = 24.9%, rounded); Today mark at 13 / 30 days = 43%.
 *   Upcoming: Electricity on Wed, Nov 18 (≈ −$91.40, estimated) shows a "18 NOV" date block.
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

test('Home shows this month’s budget: left to spend, spent of budgeted and a Today mark; Open Budget goes there', async ({ page }) => {
  await sample(page, 390);
  const b = page.getByTestId('home-budget');
  await expect(b.getByTestId('home-budget-left')).toHaveText('$720.75');
  await expect(b).toContainText('Left to spend');
  await expect(b).toContainText('$239.25 spent of $960.00');
  await expect(b.getByRole('img', { name: '25% of the budget spent, 43% of the month gone' })).toBeVisible();
  await b.getByRole('button', { name: 'Open Budget' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(page.getByTestId('budget-left')).toHaveText('$720.75'); // the same figure as the Budget screen
});

test('Upcoming rows: a calendar date, the status, the amount with Mark paid under it; Mark paid still opens the form', async ({ page }) => {
  await sample(page, 390);
  const row = page.getByTestId('upcoming').locator('.up-row').first();
  await expect(row.locator('.up-date')).toHaveText('18Nov');
  await expect(row.locator('.up-date')).toHaveAttribute('aria-hidden', 'true');
  await expect(row).toContainText('Wed, Nov 18'); // the full date stays for screen readers
  await expect(row).toContainText('Estimated');
  await expect(row.locator('.up-amount')).toHaveText('≈−$91.40');
  const [amount, action] = [(await row.locator('.up-amount').boundingBox())!, (await row.locator('.up-action').boundingBox())!];
  expect(action.y).toBeGreaterThan(amount.y); // the action sits under the amount
  expect(action.height).toBeGreaterThanOrEqual(36);
  await row.getByRole('button', { name: 'Mark paid: Electricity' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Electricity'); // the form is for this item
});

test('phones: the top bar holds only the glass action buttons (no hidden focusable name); glass circles 44 px', async ({ page }) => {
  await sample(page, 390);
  await expect(page.locator('.appbar .wordmark')).toBeHidden();
  expect(await page.locator('.appbar .wordmark').evaluate((e) => getComputedStyle(e).display)).toBe('none');
  for (const b of await page.locator('.appbar .ibtn').all()) {
    const r = (await b.boundingBox())!;
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([44, 44]);
    expect(await b.evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
  }
});

test('cards are white with a soft shadow on the light ground with a blue wash (Phase 10I); dark mode is flat #151B26 on #0C1018', async ({ page }) => {
  await sample(page, 390);
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(243, 245, 249)'); // #F3F5F9
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).backgroundImage)).toContain('linear-gradient'); // the wash
  expect(await page.locator('.balance-card .bal-rows').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).boxShadow])).toEqual(['rgb(255, 255, 255)', 'rgba(20, 40, 80, 0.06) 0px 6px 20px 0px, rgba(20, 40, 80, 0.05) 0px 1px 2px 0px']);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => page.locator('body').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(12, 16, 24)'); // #0C1018
  expect(await page.locator('.balance-card .bal-rows').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).boxShadow])).toEqual(['rgb(21, 27, 38)', 'none']);
});

test('no sideways scroll on Home at 320–1440 px in both themes', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const w of [320, 375, 390, 768, 1024, 1440]) {
      await sample(page, w, scheme);
      await go(page, '/');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${scheme} ${w}`).toBeLessThanOrEqual(0);
    }
  }
});
