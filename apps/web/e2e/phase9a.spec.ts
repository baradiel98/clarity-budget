import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, PASS, toDashboard } from './helpers';

/**
 * Phase 9A (audit H1) in Chromium with a real encrypted vault. The onboarding helper sets up: checking $1,200; Rent
 * $1,400 due monthly from Thu, Oct 1, 2026. The clock is then moved to Oct 1 (reload → unlock), Rent's due day.
 * Capturing "Rent $1,400 today" offers the scheduled rent, ticked (name evidence, the Add form's rule); saved linked,
 * the rent is counted once: Safe to Spend is exactly what it was before. Unticked, the rent is counted twice: $1,400.00
 * lower. (Values read from the page and compared; the difference is the hand-worked $1,400.00.)
 */
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, '').replace('−', '-')) * 100) * (s.includes('−') || s.startsWith('Short') ? -1 : 1);
async function onOct1(page: Page) {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const sts = async (page: Page) => cents((await page.getByTestId('safe-to-spend').textContent())!);
async function captureRent(page: Page, keepLink: boolean) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Clarity Capture/ }).click();
  await page.getByTestId('capture-text').fill('Rent $1,400 today');
  await page.getByTestId('capture-read').click();
  const link = page.getByTestId('capture-occurrence');
  await expect(link).toContainText('This pays Rent due Oct 1, so it won’t be counted again in your forecast.');
  await expect(link.getByRole('checkbox')).toBeChecked();
  await expect(page.getByTestId('capture-occurrence-weak')).toHaveCount(0);
  if (!keepLink) await link.getByRole('checkbox').uncheck();
  await page.getByTestId('approve-all').click();
  await expect(page.getByTestId('draft')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Home/ }).click();
}

test('Capture "Rent $1,400 today" on its due day: linked, the rent is counted once (Safe to Spend unchanged)', async ({ page }) => {
  await onOct1(page);
  const before = await sts(page);
  await expect(page.getByTestId('upcoming')).toContainText('Rent');
  await captureRent(page, true);
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  expect(await sts(page)).toBe(before);
  await expect(page.getByTestId('upcoming').getByText('Rent', { exact: true })).toHaveCount(0); // Oct 1 recorded; Nov 1 is after the window
});

test('the user unticks the suggestion: saved unlinked, so the rent is counted twice ($1,400.00 lower), as chosen', async ({ page }) => {
  await onOct1(page);
  const before = await sts(page);
  await captureRent(page, false);
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  expect(await sts(page)).toBe(before - 140000);
});
