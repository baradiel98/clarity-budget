import { expect, test, type Page } from '@playwright/test';
import { openFullForm, startOver } from './helpers';

/**
 * Phase 4A.5.9 through the real UI: a negative savings balance reduces Safe to Spend; a partial pending match in
 * Update balance; a statement row that is a pending deposit clearing. Sample data: Safe to Spend $2,421.42,
 * Everyday Checking posted $2,871.23. Today Fri, Nov 13, 2026.
 */
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function pendingRefund(page: Page, amount: string, merchant: string) {
  await openFullForm(page);
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: 'Refund', exact: true }).click();
  await d.getByTestId('amount').fill(amount);
  await d.getByTestId('merchant').fill(merchant);
  await d.getByLabel('Account', { exact: true }).selectOption({ label: 'Everyday Checking' });
  await d.getByRole('button', { name: 'Notes, split or pending' }).click();
  await d.getByLabel(/Pending/).check();
  await d.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('a savings account at −$50 reduces Safe to Spend by $50 and is named; a positive one adds nothing', async ({ page }) => {
  await sample(page);
  await go(page, '/settings#accounts');
  await page.getByRole('button', { name: 'Add account' }).click();
  const a = page.getByRole('dialog');
  await a.getByLabel('Name').fill('Holiday fund');
  await a.getByRole('group', { name: 'Account type' }).getByRole('button', { name: 'Savings' }).click();
  await a.getByLabel('Balance today').fill('-50');
  await a.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // saved: leaving a filled-in form asks (Phase 12B)
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,371.42');
  await expect(page.getByTestId('warnings')).toContainText('Holiday fund is overdrawn by $50.00');
  await page.getByTestId('why-sts').click();
  await expect(page.getByRole('dialog')).toContainText('Holiday fund overdrawn balance');
  await expect(page.getByRole('dialog')).toContainText('a negative balance on an account not counted as spendable; still owed');
});

test('Update balance: a +$200 difference with a $300 pending deposit is flagged as possibly part of it', async ({ page }) => {
  await sample(page);
  await pendingRefund(page, '300', 'Store return');
  await go(page, '/settings#accounts');
  await page.getByRole('button', { name: 'Update balance of Everyday Checking' }).click();
  const u = page.getByRole('dialog');
  await u.getByLabel('Posted balance per bank').fill('3071.23');
  const m = u.getByTestId('pending-match');
  // Phase 4A.5.10 wording: it never implies the search was exhaustive
  await expect(m).toContainText('Pending items could explain some or all of this difference');
  await expect(m).toContainText('Clarity checks exact combinations of up to 3 items only, so several of these together could also make up the whole difference.');
  await expect(m).toContainText('If you record +$200.00 now instead and they clear later, the overlapping part is counted twice.');
  await expect(m).toContainText('Store return · Refund · pending');
  await expect(u.getByRole('button', { name: 'Record adjustment' })).toBeDisabled();
  await u.getByTestId('pending-unrelated').check();
  await u.getByRole('button', { name: 'Record adjustment' }).click();
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,621.42'); // +200; the pending $300 still not spendable
});

test('import: a statement row that is a pending deposit clearing is left out and named; Mark posted reconciles without an adjustment', async ({ page }) => {
  // (Phase 4A.5.10: the row now asks for an explicit decision; see phase4a510.spec.ts)
  await sample(page);
  await pendingRefund(page, '300', 'Store return');
  await page.getByRole('link', { name: 'Import Statement' }).click();
  await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
  await page.getByTestId('import-file').setInputFiles({ name: 'nov.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n2026-11-13,AMAZON REFUND 8812,300.00,3171.23\n') });
  await page.getByTestId('to-review').click();
  await expect(page.getByTestId('import-count')).toHaveText('0 selected');
  // Phase 4A.5.12: the row lists the transactions it could be; the balance check points to the row (one place to decide)
  await expect(page.getByTestId('review-table')).toContainText("Could be a transaction already in Clarity. Choose which one it is, or that it's a different transaction.");
  const rc = page.getByTestId('reconciliation');
  await expect(rc).toContainText("Clarity's posted balance after this import");
  await expect(rc.getByTestId('import-pending-match')).toContainText('Store return');
  await expect(rc.getByTestId('import-pending-match')).toContainText('resolve it in row 2 above');
  await expect(rc.getByRole('button', { name: 'Mark Store return posted' })).toHaveCount(0);
  await page.getByTestId('match-choice-2').getByLabel(/^It's this one: Nov 13 · Store return · \+\$300\.00 · Everyday Checking · pending$/).check();
  await expect(rc).toContainText('Matches');
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-done')).toBeVisible();
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,721.42'); // +300 once
});
