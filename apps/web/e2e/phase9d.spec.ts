import { expect, test, type Page } from '@playwright/test';
import { openFullForm, startOver } from './helpers';

/**
 * Phase 9D (audit H3) in Chromium, sample data (Fri, Nov 13, 2026): amounts typed with a comma decimal are read
 * correctly and shown ("Read as $12.50"); "1,250" (thousands or decimals?) is refused with the reason; plain
 * dot-decimal input behaves as before. A desktop browser has no comma-decimal keypad, so the text is typed directly.
 */
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);

test('Add Transaction: "12,50" is $12.50 and says so; "1,250" is refused with the reason; "12.50" needs no note', async ({ page }) => {
  await sample(page);
  await openFullForm(page);
  const d = page.getByRole('dialog');
  await d.getByTestId('amount').fill('1,250');
  await expect(d.getByTestId('amount-note')).toHaveText('“1,250” is unclear: the comma could separate thousands or decimals. Type 1250 for $1,250.00, or use at most 2 decimal places (like 12.50 or 12,50).');
  await d.getByTestId('merchant').fill('Locale test');
  await d.getByTestId('save-tx').click();
  await expect(d).toBeVisible(); // not saved
  await d.getByTestId('amount').fill('12.50');
  await expect(d.getByTestId('amount-note')).toHaveCount(0);
  await d.getByTestId('amount').fill('12,50');
  await expect(d.getByTestId('amount-note')).toHaveText('Read as $12.50');
  await expect(d.getByTestId('amount')).toHaveAttribute('aria-describedby', /.+/);
  await d.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(page, '/transactions');
  const row = page.locator('tr', { hasText: 'Locale test' });
  await expect(row).toContainText('12.50');
  await expect(row).not.toContainText('1,250');
});

test('Budget: "1,250" is refused with the reason (nothing saved); "12,50" is saved as $12.50', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const input = page.getByTestId('budget-cat_entertainment').getByRole('textbox');
  await input.fill('1,250');
  await input.blur();
  await expect(page.getByText('“1,250” is unclear: the comma could separate thousands or decimals.', { exact: false })).toBeVisible();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await input.fill('12,50');
  await input.blur();
  await expect(page.getByTestId('budget-cat_entertainment').getByRole('textbox')).toHaveValue('12.50'); // saved $12.50 (the field shows the stored budget)
  await expect(page.getByTestId('budget-cat_entertainment').getByRole('textbox')).not.toHaveAttribute('aria-invalid', 'true');
});
