import { expect, test, type Page } from '@playwright/test';
import { openFullForm, toEdit, startOver } from './helpers';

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
  await startOver(page);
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
  await expect(s.getByTestId('weekly-list').locator('li')).toHaveText([
    /^Nov 1–7\s*November\s*\$1,551\.57\s*October\s*\$1,571\.60$/, /^Nov 8–14\s*so far\s*November\s*\$172\.16\s*October\s*\$147\.14$/, // Phase 29: every week is a row, its bars and its amounts together
    /^Nov 15–21\s*not started\s*October\s*\$184\.25$/, /^Nov 22–28\s*not started\s*October\s*\$164\.20$/, /^Nov 29–30\s*not started\s*October\s*\$30\.00$/]);
  await expect(s.locator('.wkb-now')).toHaveCount(2); // weeks that have not started have no bar
  await expect(s.locator('.wkb-was')).toHaveCount(5);
  await expect(s.getByTestId('report-by-week-line')).toHaveText('$4.99 more than October by the same day ($1,723.73 against $1,718.74).');
  // one true scale from zero: each bar's length over the longest (October's $1,571.60) is its amount over that amount
  const bars = await s.locator('.wkb-bars i').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  [1551.57, 1571.6, 172.16, 147.14, 184.25, 164.2, 30].forEach((amount, i) => expect(bars[i]! / bars[1]!).toBeCloseTo(amount / 1571.6, 2));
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
  await toEdit(page, 'Whole Foods');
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
  await page.keyboard.press('Escape'); // back to its page, then out
  await expect(page.getByRole('dialog', { name: 'Whole Foods' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openFullForm(page, () => page.getByRole('button', { name: 'Add Transaction' }).first().click());
  await expect(page.getByRole('dialog').getByTestId('merchant-history')).toHaveCount(0); // not when adding
});
