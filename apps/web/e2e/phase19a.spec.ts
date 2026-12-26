import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 19a (owner: "Start with net worth"). Sample data, today Nov 13, 2026. The hand-entered sample values on that day
 * (packages/data/src/demo.ts): 401(k) $39,450.00, Brokerage $12,850.00, Honda Civic $14,500.00, Car loan $9,450.00.
 * Bank accounts and the card come from their balances (Savings $5,200.00, Everyday Checking $2,871.23, Visa $253.41 owed).
 *   own   5,200.00 + 2,871.23 + 12,850.00 + 39,450.00 + 14,500.00 = $74,871.23
 *   owe   253.41 + 9,450.00                                         = $9,703.41
 *   net   74,871.23 − 9,703.41                                      = $65,167.82
 *   cash minus card debt  5,200.00 + 2,871.23 − 253.41               = $7,817.82
 */
async function openNetWorth(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await page.getByRole('link', { name: 'Net worth' }).first().click();
  await expect(page.getByRole('heading', { name: 'Net worth', level: 1 })).toBeVisible();
}
const total = (page: Page) => page.getByTestId('nw-total');

test('sample data: the hand-worked totals, groups and wording', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await openNetWorth(page);
  await expect(total(page)).toHaveText('$65,167.82');
  await expect(page.getByTestId('nw-assets')).toHaveText('$74,871.23');
  await expect(page.getByTestId('nw-debts')).toHaveText('$9,703.41');
  await expect(page.getByTestId('nw-liquid')).toHaveText('$7,817.82');
  await expect(page.getByTestId('nw-group-retirement')).toContainText('$39,450.00');
  await expect(page.getByTestId('nw-group-investment')).toContainText('$12,850.00');
  await expect(page.getByTestId('nw-group-vehicle')).toContainText('$14,500.00');
  await expect(page.getByTestId('nw-group-loan')).toContainText('$9,450.00');
  await expect(page.getByTestId('nw-group-cards')).toContainText('$253.41');
  await expect(page.getByTestId('nw-chart')).toBeVisible();
  await expect(page.getByTestId('nw-note')).toContainText('Nothing here changes Safe to Spend.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(errors).toEqual([]);
});

test('adding a $250,000.00 home raises net worth by exactly that and leaves Safe to Spend alone', async ({ page }) => {
  await openNetWorth(page);
  await page.getByRole('link', { name: 'Home' }).first().click();
  const sts = await page.getByTestId('safe-to-spend').innerText();
  await page.getByRole('link', { name: 'Net worth' }).first().click();

  await page.getByTestId('nw-add').click();
  await page.getByTestId('nw-kind').selectOption('home');
  await page.getByTestId('nw-name').fill('House');
  await page.getByTestId('nw-value').fill('250000');
  await page.getByTestId('nw-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 65,167.82 + 250,000.00
  await expect(total(page)).toHaveText('$315,167.82');
  await expect(page.getByTestId('nw-group-home')).toContainText('Updated today');

  await page.getByRole('link', { name: 'Home' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText(sts);
});

test('a debt: adding a $1,000.00 loan lowers net worth by exactly that; an empty name is refused', async ({ page }) => {
  await openNetWorth(page);
  await page.getByTestId('nw-add').click();
  await page.getByTestId('nw-kind').selectOption('loan');
  await expect(page.getByText('Amount still owed')).toBeVisible();
  await page.getByTestId('nw-value').fill('1000');
  await page.getByTestId('nw-save').click();
  await expect(page.getByText('Give it a name.')).toBeVisible();
  await page.getByTestId('nw-name').fill('Family loan');
  await page.getByTestId('nw-save').click();
  // 65,167.82 − 1,000.00
  await expect(total(page)).toHaveText('$64,167.82');
});

test('update, paid off and restore, remove and undo', async ({ page }) => {
  await openNetWorth(page);
  // Brokerage 12,850.00 → 13,850.00: +1,000.00
  await page.getByRole('button', { name: 'Update Brokerage' }).click();
  await page.getByTestId('nw-update-value').fill('13850');
  await page.getByTestId('nw-value-save').click();
  await expect(total(page)).toHaveText('$66,167.82');
  await expect(page.getByTestId('nw-group-investment')).toContainText('Updated today');

  // Car loan paid off: owes 0 from today, so 66,167.82 + 9,450.00
  page.once('dialog', (d) => { expect(d.message()).toContain('Mark Car loan as paid off?'); void d.accept(); });
  await page.getByRole('button', { name: 'Update Car loan' }).click();
  await page.getByRole('button', { name: 'Paid off' }).click();
  await expect(total(page)).toHaveText('$75,617.82');
  await expect(page.getByTestId('nw-closed')).toContainText('Sold or paid off (1)');
  await page.getByTestId('nw-closed').locator('summary').click();
  await page.getByRole('button', { name: 'Restore Car loan' }).click();
  // paying off recorded $0 owed today, so restoring brings it back at $0 and the total does not change
  await expect(total(page)).toHaveText('$75,617.82');
  await expect(page.getByTestId('nw-group-loan')).toContainText('$0.00');

  // Remove the Honda Civic: 75,617.82 − 14,500.00; then undo
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Update Honda Civic' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(total(page)).toHaveText('$61,117.82');
  await page.locator('.toast').filter({ hasText: 'Honda Civic' }).getByRole('button', { name: 'Undo' }).click();
  await expect(total(page)).toHaveText('$75,617.82');
});

test('phones: rows keep the amount beside the name; no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('link', { name: 'Net worth' }).click();
  await expect(total(page)).toHaveText('$65,167.82');
  const rows = await page.locator('.nw-side .nw-item').evaluateAll((els) => els.map((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length));
  expect(rows.length).toBe(7);
  expect(rows.every((n) => n === 2)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
