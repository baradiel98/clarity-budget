import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 12D (owner-approved combined design) in Chromium. Hand-checked (sample data, Fri, Nov 13, 2026):
 * November so far $1,723.73 = Nov 1–7 $1,551.57 + Nov 8–13 $172.16; October $1,571.60 and $147.14 for those weeks;
 * October by the 13th $1,718.74 → $4.99 more. Whole Foods: Nov −$64.12; Oct −$71.20 − $72.95 = −$144.15; Sep −$143.60.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

test('Reports › this month by week: the total, the started weeks with October, the comparison; first on the page', async ({ page }) => {
  await sample(page);
  await go(page, '/reports');
  const s = page.getByTestId('report-by-week');
  await expect(s.getByRole('heading', { name: 'November 2026 so far' })).toBeVisible();
  await expect(s.getByTestId('report-by-week-spent')).toHaveText('$1,723.73');
  await expect(s.getByTestId('weekly-list').locator('li')).toHaveText([/^Nov 1 to Nov 7\s*\$1,551\.57\s*October \$1,571\.60$/, /^Nov 8 to Nov 14, so far\s*\$172\.16\s*October \$147\.14$/]);
  await expect(s.locator('.wk12-now')).toHaveCount(2); // weeks that have not started have no bar
  await expect(s.locator('.wk12-last')).toHaveCount(5);
  await expect(s.getByTestId('report-by-week-line')).toHaveText('$4.99 more than October by the same day ($1,723.73 against $1,718.74).');
  await expect(s.getByTestId('weekly-bars')).toHaveAttribute('aria-label', /Nov 15 to Nov 21: not started \(October \$184\.25\)/);
  const [bw, wk] = [(await s.boundingBox())!, (await page.getByTestId('report-week').boundingBox())!];
  expect(bw.y).toBeLessThan(wk.y); // before This week
  for (const w of [320, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${w}`).toBeLessThanOrEqual(0);
  }
});

test('Edit transaction › the merchant’s recorded history by month; three months, then the rest', async ({ page }) => {
  await sample(page, 1280);
  await page.evaluate(() => { history.pushState({}, '', '/transactions'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.locator('table.data').getByRole('button', { name: 'Whole Foods', exact: true }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Edit transaction' });
  const h = dlg.getByTestId('merchant-history');
  await expect(h.getByRole('heading')).toHaveText('Whole Foods, recorded · by month');
  const months = h.getByTestId('merchant-month');
  await expect(months).toHaveCount(3);
  await expect(months.nth(0)).toHaveText(/^November 2026 so far\s*−\$64\.12\s*Thu, Nov 12 · Visa Card\s*−\$64\.12$/);
  await expect(months.nth(1)).toHaveText(/^October 2026\s*−\$144\.15\s*Tue, Oct 27 · Visa Card\s*−\$71\.20\s*Sat, Oct 3 · Everyday Checking\s*−\$72\.95$/);
  await expect(months.nth(2)).toContainText('September 2026−$143.60');
  await h.getByTestId('merchant-more').click();
  await expect(months).toHaveCount(6);
  await expect(h.getByTestId('merchant-more')).toHaveText('Show fewer');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add Transaction' }).first().click();
  await expect(page.getByRole('dialog').getByTestId('merchant-history')).toHaveCount(0); // not when adding
});
