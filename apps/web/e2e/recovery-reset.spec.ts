import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, PASS, toDashboard } from './helpers';

/**
 * Phase 8B in Chromium (production build, real vault, real cryptography): after unlocking with the recovery key, set a
 * new passphrase without the old one. Nothing is mocked.
 */
const NEW = 'maple harbor violin';
const RESET_HINT = 'You unlocked with your recovery key, so you can set a new passphrase without the old one.';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const passField = (page: Page) => page.getByLabel('Passphrase', { exact: true });
const unlockBtn = (page: Page) => page.getByRole('button', { name: 'Unlock', exact: true });

async function lockedVault(page: Page) {
  await fresh(page);
  const key = await onboard(page);
  await toDashboard(page);
  const monthEnd = (await page.getByTestId('month-end').textContent())!;
  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  return { key, monthEnd };
}
async function unlockWithKey(page: Page, key: string) {
  await page.getByRole('button', { name: 'Use recovery key instead' }).click();
  await page.getByLabel('Recovery key', { exact: true }).fill(key);
  await page.getByLabel('Recovery key', { exact: true }).press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}
/** Unlocking returns to the screen that was open; check the figures on Home. */
async function monthEndShown(page: Page, expected: string) {
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/');
  await expect(page.getByTestId('month-end')).toHaveText(expected);
}
const storage = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href);

test('recovery-key session: errors and cancel change nothing; then the new passphrase works, the old one does not, the recovery key still does', async ({ page }) => {
  const { key, monthEnd } = await lockedVault(page);
  // the recovery view says what is possible once unlocked
  await page.getByRole('button', { name: 'Use recovery key instead' }).click();
  await expect(page.getByTestId('recovery-reset-hint')).toHaveText('Forgot your passphrase? Once you’re in, you can set a new one in Settings, under Security.');
  await page.getByRole('button', { name: 'Use passphrase instead' }).click();
  await unlockWithKey(page, key);

  await go(page, '/settings#security');
  const row = page.getByTestId('recovery-reset-row');
  await expect(row).toContainText(RESET_HINT);
  await row.getByRole('button', { name: 'Set new passphrase' }).click();
  const dlg = page.getByRole('dialog', { name: 'Set a new passphrase' });
  const keyField = dlg.getByLabel('Recovery key', { exact: true });
  await expect(keyField).toBeFocused();
  const save = dlg.getByTestId('recovery-reset-save');

  await save.click();
  await expect(dlg).toContainText('Enter your recovery key.');
  await keyField.fill(key);
  await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
  await dlg.getByLabel('Confirm passphrase').fill(NEW + 'x');
  await save.click();
  await expect(dlg).toContainText('Passphrases do not match.');
  await dlg.getByLabel('Passphrase', { exact: true }).fill('short');
  await dlg.getByLabel('Confirm passphrase').fill('short');
  await save.click();
  await expect(dlg).toContainText('Use at least 10 characters.');
  await keyField.fill('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH');
  await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
  await dlg.getByLabel('Confirm passphrase').fill(NEW);
  await save.click();
  await expect(dlg).toContainText('That recovery key does not match. Nothing was changed.');
  await expect(keyField).toHaveValue('');
  // cancel: closes; reopening starts empty
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(dlg).toHaveCount(0);
  await row.getByRole('button', { name: 'Set new passphrase' }).click();
  await expect(keyField).toHaveValue('');
  await expect(dlg.getByLabel('Passphrase', { exact: true })).toHaveValue('');
  await dlg.getByRole('button', { name: 'Cancel' }).click();

  // nothing changed so far: the old passphrase still unlocks
  await page.getByRole('button', { name: 'Lock' }).click();
  await passField(page).fill(PASS);
  await unlockBtn(page).click();
  await monthEndShown(page, monthEnd);
  // and a passphrase session has no recovery-only option
  await go(page, '/settings#security');
  await expect(page.getByRole('heading', { name: 'Security' })).toBeVisible();
  await expect(page.getByTestId('recovery-reset-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lock' }).click();

  // the real thing
  await unlockWithKey(page, key);
  await go(page, '/settings#security');
  await page.getByTestId('recovery-reset-row').getByRole('button', { name: 'Set new passphrase' }).click();
  await keyField.fill(key);
  await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
  await dlg.getByLabel('Confirm passphrase').fill(NEW);
  await save.click();
  await expect(page.getByText('New passphrase set. Use it the next time you unlock. Your recovery key still works.')).toBeVisible();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByTestId('recovery-reset-row')).toHaveCount(0);
  const stored = await storage(page);
  expect(stored).not.toContain(NEW);
  expect(stored).not.toContain(key);

  await page.getByRole('button', { name: 'Lock' }).click();
  await passField(page).fill(PASS);
  await unlockBtn(page).click();
  await expect(page.getByRole('alert')).toHaveText('That passphrase is not correct.');
  await passField(page).fill(NEW);
  await unlockBtn(page).click();
  await monthEndShown(page, monthEnd);
  await page.getByRole('button', { name: 'Lock' }).click();
  await unlockWithKey(page, key);
  await monthEndShown(page, monthEnd);
  // a reload (a new session) after a recovery unlock starts locked and decides afresh
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
});

test('the usual Change passphrase still needs the current passphrase', async ({ page }) => {
  await lockedVault(page);
  await passField(page).fill(PASS);
  await unlockBtn(page).click();
  await go(page, '/settings#security');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Change passphrase' });
  await dlg.getByLabel('Current passphrase').fill('not the passphrase');
  await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
  await dlg.getByLabel('Confirm passphrase').fill(NEW);
  await dlg.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(dlg).toContainText('That passphrase is not correct.');
});
