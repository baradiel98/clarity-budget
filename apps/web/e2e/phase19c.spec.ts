import { expect, test, type Page } from '@playwright/test';
import { openFullForm, startOver } from './helpers';

/**
 * Phase 19c (owner: "a way for the app to tell me how much money I am supposed to have the day I login"). Home shows
 * Balance by day for today. Sample data, today Nov 13, 2026: Everyday Checking $2,871.23 and Savings $5,200.00, nothing
 * pending (the same figures phase10m.spec.ts checks on the Balance by day page). Visa is a card, so it is not listed.
 */
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('bank-today')).toBeVisible();
}
const card = (page: Page) => page.getByTestId('bank-today');

test('Home: what the bank should show, per account; a card is listed after them as owed, never as a bank balance; Check opens Balance by day', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await sample(page);
  await expect(card(page).getByRole('heading')).toHaveText('Your bank should show');
  await expect(card(page).locator('li')).toHaveText([/^Everyday Checking\$2,871\.23$/, /^Savings\$5,200\.00$/, /^Visa Card\$253\.41 owed$/]);
  // placed after Safe to Spend, Next up and the budgets
  const order = await page.evaluate(() => [...document.querySelectorAll('[data-testid="sts-group"], #h-up, #h-budget, #h-bank')].map((e) => e.getAttribute('data-testid') ?? e.id));
  expect(order).toEqual(['sts-group', 'h-up', 'h-budget', 'h-bank']);
  await card(page).getByTestId('bank-today-check').click();
  await expect(page.getByRole('heading', { name: 'Balance by day', level: 1 })).toBeVisible();
  await expect(page.getByTestId('bd-cash')).toHaveText('$2,871.23');
  expect(errors).toEqual([]);
});

test('a pending $40.00 expense: the posted balance stays $2,871.23 and the pending amount is noted under it', async ({ page }) => {
  await sample(page);
  await openFullForm(page);
  const d = page.getByRole('dialog');
  await d.getByTestId('amount').fill('40');
  await d.getByTestId('merchant').fill('Corner cafe');
  await d.getByRole('button', { name: 'Notes, split or pending' }).click();
  await d.getByLabel(/Pending/).check();
  await d.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const checking = card(page).locator('li').first();
  await expect(checking).toHaveText(/^Everyday Checking−\$40\.00 still pending\$2,871\.23$/);
  // the recorded balance on Home counts it: 2,871.23 − 40.00 = 2,831.23
  await expect(page.getByTestId('available-cash')).toHaveText('$2,831.23');
});

test('phone width: no sideways scroll, amounts on the same line as the names', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const rows = card(page).locator('li');
  for (let i = 0; i < 3; i++) {
    const r = rows.nth(i);
    const [name, amount] = await Promise.all([r.locator('.h11-an').boundingBox(), r.locator('.num').boundingBox()]);
    expect(Math.abs(name!.y - amount!.y)).toBeLessThan(12);
  }
});
