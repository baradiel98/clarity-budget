import { expect, test, type Page } from '@playwright/test';
import { openPlanning, startOver } from './helpers';

/**
 * Phase 25 (owner: "Shorten Planning"): on phones the long lists start short. Hand-checked (sample data, Fri, Nov 13, 2026,
 * through Dec 31): 14 listed days → 3 + 11 more; 6 paydays → 3 + 3 more; 1 income, 4 bills, 2 transfers.
 * Monthly: paycheck $1,860.00 × 26 / 12 = $4,030.00; bills 1,450.00 + 91.40 + 65.00 + 15.49 = $1,621.89 (the QA review: the total uses the $91.40 its row shows, not the usual $88.00); savings $250.00
 * (a full-balance card payment has no fixed amount and is not in the total).
 */
async function planning(page: Page, width: number, opts: { es?: boolean; date?: string } = {}) {
  if (opts.es) await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 844 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  if (opts.date) { await page.clock.setFixedTime(new Date(opts.date)); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); }
  await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByTestId('timeline')).toBeVisible();
}
const height = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

test('phone: three days, three paydays and closed lists; every "more" says what it holds; the page is under 3,000 px', async ({ page }) => {
  await planning(page, 390);
  await expect(page.getByTestId('tl-day-when')).toHaveText(['Today', 'In 5 days', 'In 6 days']);
  await expect(page.getByTestId('payday-when')).toHaveText(['In 6 days', 'In 20 days', 'In 34 days']);
  await expect(page.locator('.item-row')).toHaveCount(0);
  await expect(page.getByTestId('low-point-start')).toHaveCount(0);
  await expect(page.getByTestId('tl-more')).toHaveText('11 more days through Dec 31');
  await expect(page.getByTestId('paydays-more')).toHaveText('3 more paydays');
  await expect(page.getByTestId('plan-fold-income')).toHaveText('Income1 item · About $4,030.00 a month');
  await expect(page.getByTestId('plan-fold-bills')).toHaveText('Bills & subscriptions4 items · About $1,621.89 a month');
  await expect(page.getByTestId('plan-fold-transfers')).toHaveText('Transfers & savings2 items · About $250.00 a month, without Card payment');
  // the headline and what is not included stay in view
  await expect(page.getByTestId('plan-low')).toHaveText('$2,621.42');
  await expect(page.getByTestId('timeline-scope')).toContainText('Rent $1,450.00 on Jan 1, not included');
  expect(await height(page)).toBeLessThan(3000);
});

test('phone, keyboard: each fold opens and closes in place, keeps focus and is at least 44 px tall; nothing is missing inside', async ({ page }) => {
  await planning(page, 390);
  for (const id of ['low-point-toggle', 'tl-more', 'paydays-more', 'plan-fold-income', 'plan-fold-bills', 'plan-fold-transfers']) {
    const b = page.getByTestId(id);
    expect((await b.boundingBox())!.height, id).toBeGreaterThanOrEqual(44);
    await b.focus();
    await page.keyboard.press('Enter');
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    await expect(b).toBeFocused();
  }
  await expect(page.getByTestId('tl-day')).toHaveCount(14);
  await expect(page.getByTestId('payday-when')).toHaveCount(6);
  await expect(page.locator('.item-row')).toHaveCount(7);
  await expect(page.getByTestId('low-point-start')).toBeVisible();
  await expect(page.getByTestId('tl-more')).toHaveText('Show fewer');
  await page.getByTestId('tl-more').press('Enter');
  await expect(page.getByTestId('tl-day')).toHaveCount(3);
  // adding from inside a list still opens the right form
  await page.getByTestId('plan-add-bills').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a projected shortfall (Sun, Jan 10, 2027) opens its explanation at once; it can be closed', async ({ page }) => {
  await planning(page, 390, { date: '2027-01-10T10:00:00' });
  await expect(page.getByTestId('plan-statement')).toContainText('Projected below zero');
  const t = page.getByTestId('low-point-toggle');
  await expect(t).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('low-point-largest').first()).toBeVisible();
  await t.click();
  await expect(t).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('low-point-largest')).toHaveCount(0);
});

test('320 px, Spanish: the words, no sideways scroll, closed and open', async ({ page }) => {
  await planning(page, 320, { es: true });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await expect(page.getByTestId('tl-more')).toHaveText('11 días más hasta el 31 dic');
  await expect(page.getByTestId('paydays-more')).toHaveText('3 días de pago más');
  await expect(page.getByTestId('plan-fold-bills')).toHaveText('Facturas y suscripciones4 elementos · Aprox. $1,621.89 al mes');
  expect(await sideways()).toBeLessThanOrEqual(0);
  await openPlanning(page);
  expect(await sideways()).toBeLessThanOrEqual(0);
});

test('computers keep everything open', async ({ page }) => {
  await planning(page, 1440);
  await expect(page.getByTestId('tl-day')).toHaveCount(14);
  await expect(page.locator('.item-row')).toHaveCount(7);
  await expect(page.getByTestId('low-point-start')).toBeVisible();
  for (const id of ['low-point-toggle', 'tl-more', 'paydays-more', 'plan-fold-bills']) await expect(page.getByTestId(id)).toHaveCount(0);
});
