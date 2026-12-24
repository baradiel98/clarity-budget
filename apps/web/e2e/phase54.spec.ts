import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, section, toDashboard, toTransactions } from './helpers';

/** Phase 54: Ctrl+Z on Transactions means the newest change. It used to reach past one that offers no Undo to an older one. */
async function start(page: Page) {
  await fresh(page);
  await onboard(page, { withBill: false });
  await toDashboard(page);
  await toTransactions(page);
  await addExpense(page, '6.50', 'Shop');
  await expect(page.getByRole('row', { name: /Shop/ })).toBeVisible();
}
const undoKey = async (page: Page) => { await page.locator('h1').first().click(); await page.keyboard.press('Control+z'); };

test('the purchase just added goes back; with a newer setting in between it stays, and the page says why', async ({ page }) => {
  await start(page);
  await undoKey(page);
  await expect(page.locator('.toast-host')).toContainText('Undone: Added Shop');
  await expect(page.getByRole('row', { name: /Shop/ })).toHaveCount(0);

  await addExpense(page, '6.50', 'Shop');
  await page.getByRole('link', { name: 'Settings' }).click();
  await section(page, 'Preferences');
  await page.getByLabel('Lock automatically after').selectOption('5');
  await toTransactions(page);
  await expect(page.getByRole('row', { name: /Shop/ })).toBeVisible();
  await undoKey(page);
  await expect(page.locator('.toast-host')).toContainText('Your newest change can’t be undone with this shortcut. Nothing was changed.');
  await expect(page.getByRole('row', { name: /Shop/ })).toBeVisible();
  // kept in storage too
  await page.getByRole('link', { name: 'Settings' }).click();
  await section(page, 'Preferences');
  await expect(page.getByLabel('Lock automatically after')).toHaveValue('5');
});

test('Preferences: the lists keep what was chosen (it was read too late, and the old choice was saved again)', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  const open = async () => { await page.getByRole('link', { name: 'Settings' }).click(); await section(page, 'Preferences'); };
  const lists = ['Lock automatically after', 'Default account for new transactions'].map((name) => page.getByLabel(name));
  await open();
  const chosen: string[] = [];
  for (const list of lists) {
    const now = await list.inputValue();
    const other = (await list.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).find((v) => v !== now)!;
    await list.selectOption(other);
    await expect(list).toHaveValue(other);
    chosen.push(other);
  }
  await toTransactions(page);
  await open();
  for (const [i, list] of lists.entries()) await expect(list).toHaveValue(chosen[i]!);
});
