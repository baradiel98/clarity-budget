import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 19b (owner: "household owners"). Sample data, today Nov 13, 2026 (figures from phase19a.spec.ts):
 *   Everyone: net worth $65,167.82; Everyday Checking $2,871.23; Savings $5,200.00.
 * Checking → Alex, Savings → Sam, everything else stays Shared:
 *   Alex   $2,871.23
 *   Sam    $5,200.00
 *   Shared 65,167.82 − 2,871.23 − 5,200.00 = $57,096.59     (2,871.23 + 5,200.00 + 57,096.59 = 65,167.82)
 * Safe to Spend ($2,421.42) never changes: owners are labels for net worth only.
 */
async function sample(page: Page, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const PATH = { Settings: '/settings#household', Accounts: '/settings#accounts', 'Net worth': '/net-worth', Home: '/' } as const;
// in-app navigation (a reload would leave sample data); phones keep Settings and Net worth under More
const go = async (page: Page, name: keyof typeof PATH) => {
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, PATH[name]);
};
async function addPeople(page: Page, ...names: string[]) {
  await go(page, 'Settings');
  const h = page.getByTestId('household');
  await expect(h.getByTestId('household-empty')).toHaveText('Just you so far. Everything counts as shared.');
  for (const n of names) {
    await h.getByTestId('household-name').fill(n);
    await h.getByTestId('household-add').click();
    await expect(h.getByTestId('household-person').filter({ hasText: n })).toBeVisible();
  }
}
async function setOwner(page: Page, account: string, owner: string) {
  await go(page, 'Accounts');
  await page.getByRole('button', { name: `Edit ${account}` }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Belongs to').selectOption({ label: owner });
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toHaveCount(0);
}
const total = (page: Page) => page.getByTestId('nw-total');
const pick = (page: Page, label: string) => page.getByTestId('nw-filter').getByRole('button', { name: label, exact: true }).click();

test('without people nothing changes: no filter, no owner lines, no owner field', async ({ page }) => {
  await sample(page);
  await go(page, 'Net worth');
  await expect(total(page)).toHaveText('$65,167.82');
  await expect(page.getByTestId('nw-filter')).toHaveCount(0);
  await expect(page.getByTestId('nw-owner')).toHaveCount(0);
  await page.getByTestId('nw-add').click();
  await expect(page.getByRole('dialog').getByLabel('Belongs to')).toHaveCount(0);
});

test('people, owners and net worth per person add up to everyone; Safe to Spend unchanged', async ({ page }) => {
  await sample(page);
  await addPeople(page, 'Alex', 'Sam');
  // a repeated name (any case) is refused
  await page.getByTestId('household-name').fill('alex');
  await page.getByTestId('household-add').click();
  await expect(page.getByTestId('household-error')).toHaveText('Someone in your household already has that name.');
  await page.getByTestId('household-name').fill('');

  await setOwner(page, 'Everyday Checking', 'Alex');
  await setOwner(page, 'Savings', 'Sam');
  const checkingId = await page.locator('[data-testid^="account-owner-"]').first().getAttribute('data-testid');
  expect(checkingId).toBeTruthy();
  await expect(page.locator('#accounts')).toContainText('Alex');
  await go(page, 'Settings');
  await expect(page.getByTestId('household-person').filter({ hasText: 'Alex' })).toContainText('1 account or asset');

  await go(page, 'Net worth');
  await expect(page.getByTestId('nw-filter').getByRole('button')).toHaveText(['Everyone', 'Alex', 'Sam', 'Shared']);
  await expect(total(page)).toHaveText('$65,167.82');
  await expect(page.getByTestId('nw-group-cash')).toContainText('Everyday Checking');
  // largest first: Savings (Sam), Checking (Alex), then the shared Brokerage, 401(k) and Honda Civic
  await expect(page.getByTestId('nw-own').getByTestId('nw-owner')).toHaveText([' · Sam', ' · Alex', ' · Shared', ' · Shared', ' · Shared']);
  await pick(page, 'Alex');
  await expect(total(page)).toHaveText('$2,871.23');
  await expect(page.getByTestId('nw-whose')).toHaveText('Net worth · Alex');
  await expect(page.getByTestId('nw-filter-note')).toHaveText('Only accounts and assets that belong to Alex. Shared ones aren’t included or split.');
  await expect(page.getByTestId('nw-owner')).toHaveCount(0);
  await pick(page, 'Sam');
  await expect(total(page)).toHaveText('$5,200.00');
  await pick(page, 'Shared');
  await expect(total(page)).toHaveText('$57,096.59');
  await expect(page.getByTestId('nw-group-cash')).toHaveCount(0);
  await pick(page, 'Everyone');
  await expect(total(page)).toHaveText('$65,167.82');

  await go(page, 'Home');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
});

test('adding an asset while viewing Alex makes it Alex’s; changing its owner moves it', async ({ page }) => {
  await sample(page);
  await addPeople(page, 'Alex');
  await setOwner(page, 'Everyday Checking', 'Alex');
  await go(page, 'Net worth');
  await pick(page, 'Alex');
  await page.getByTestId('nw-add').click();
  const d = page.getByRole('dialog');
  await expect(d.getByLabel('Belongs to')).toHaveValue(/.+/); // Alex, not Shared
  await d.getByTestId('nw-kind').selectOption('vehicle');
  await d.getByTestId('nw-name').fill('Bike');
  await d.getByTestId('nw-value').fill('500');
  await d.getByTestId('nw-save').click();
  await expect(d).toHaveCount(0);
  // 2,871.23 + 500.00
  await expect(total(page)).toHaveText('$3,371.23');
  await page.getByRole('button', { name: 'Update Bike' }).click();
  await page.getByRole('dialog').getByLabel('Belongs to').selectOption({ label: 'Shared' });
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(total(page)).toHaveText('$2,871.23');
  await pick(page, 'Everyone');
  // 65,167.82 + 500.00
  await expect(total(page)).toHaveText('$65,667.82');
});

test('removing a person makes their things Shared; Undo brings them back', async ({ page }) => {
  await sample(page);
  await addPeople(page, 'Alex');
  await setOwner(page, 'Everyday Checking', 'Alex');
  page.on('dialog', (dlg) => { expect(dlg.message()).toBe('Remove Alex? Their accounts and assets become Shared. Nothing else changes.'); void dlg.accept(); });
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Remove Alex' }).click();
  await expect(page.getByTestId('household-empty')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('household-person')).toHaveText(/Alex/);
  await go(page, 'Net worth');
  await pick(page, 'Alex');
  await expect(total(page)).toHaveText('$2,871.23');
});

test('phone width: the filter fits without sideways scrolling', async ({ page }) => {
  await sample(page, 390);
  await addPeople(page, 'Alex', 'Sam');
  await go(page, 'Net worth');
  await expect(page.getByTestId('nw-filter')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await pick(page, 'Sam');
  await expect(total(page)).toHaveText('$0.00');
});
