import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 26 (owner: "The month to month area in reports look off"): Reports › Month by month cut off its Net column and sat on
 * the card's edge. Hand-checked (sample data, Nov 13, 2026): November 1,860.00 − 1,723.73 = +136.27; October 3,720.00 −
 * 2,097.19 = +1,622.81; six months 1,860 + 5 × 3,720 = 20,460.00; 1,723.73 + 2,097.19 + 2,098.74 + 2,103.34 + 2,118.29 +
 * 2,112.54 = 12,253.83; net +8,206.17.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width: number, es = false) {
  if (es) await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/** text and figures that come closer than 12 px to the sides of the card, or are cut inside it */
const tooClose = (page: Page, sel: string) => page.locator(sel).first().evaluate((card) => {
  const c = card.getBoundingClientRect();
  return [...card.querySelectorAll('th, td, h2, .num, small, .mbm-row > span')].filter((e) => e.textContent!.trim()).map((e) => {
    const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
    return b.left < c.left + 12 || b.right > c.right - 12 ? e.textContent : null;
  }).filter(Boolean);
});

for (const [w, es] of [[320, true], [390, false], [768, false], [1100, false], [1280, false], [1440, true]] as const) {
  test(`${w}px${es ? ', Spanish' : ''}: every month shows its net, income and spending, whole and inside the card`, async ({ page }) => {
    await sample(page, w, es);
    await go(page, '/reports');
    for (const span of [6, 12]) {
      await page.getByRole('button', { name: es ? `${span} meses` : `${span} months` }).click();
      await expect(page.locator('.mbm-row')).toHaveCount(span + 1);
      expect(await tooClose(page, '[aria-labelledby="r-tbl"]')).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('the figures; choosing a month with the keyboard changes the rest of the page', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/reports');
  await expect(page.getByTestId('report-row-2026-11')).toHaveText('November 2026 · so far+$136.27Income $1,860.00 · Spending $1,723.73');
  await expect(page.getByTestId('report-row-2026-11')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('report-total')).toHaveText('Total, 6 months+$8,206.17Income $20,460.00 · Spending $12,253.83');
  const oct = page.getByTestId('report-row-2026-10');
  await expect(oct).toHaveAccessibleName('October 2026: income $3,720.00, spending $2,097.19, net +$1,622.81');
  await oct.press('Enter');
  await expect(oct).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('report-net')).toHaveText('+$1,622.81');
});

test('the import tables keep clear of the card edges too', async ({ page }) => {
  await sample(page, 1280);
  await go(page, '/import');
  await page.getByTestId('import-file').setInputFiles({ name: 'nov.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n2026-11-12,WHOLE FOODS,-20.00,100.00\n2026-11-11,SHELL,-30.00,120.00\n') });
  await expect(page.getByTestId('to-review')).toBeVisible();
  expect(await tooClose(page, '.card.flush')).toEqual([]);
  await page.getByTestId('to-review').click();
  await expect(page.getByTestId('review-table')).toBeVisible();
  expect(await tooClose(page, '.card.flush')).toEqual([]);
});
