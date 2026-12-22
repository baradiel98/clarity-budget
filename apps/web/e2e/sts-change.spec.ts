import { expect, test, type Page } from '@playwright/test';
import { STS_CHANGE } from '@clarity/ask';
import { addExpense, fresh, onboard, PASS, toDashboard, openFullForm } from './helpers';

/**
 * Phase 8E in Chromium (production build, real encrypted vault): the day's Safe to Spend is saved when the app opens;
 * the next day Ask compares with it. Day 1 is Thu, Sep 3, 2026 at 10:00 (local); day 2 is Fri, Sep 4.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function askQ(page: Page, q: string) {
  const before = await page.getByTestId('ask-entry').count();
  await page.getByTestId('ask-input').fill(q);
  await page.getByTestId('ask-input').press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(before + 1);
  return page.getByTestId('ask-entry').first();
}

test('the next day: what changed since the figure saved yesterday (a purchase recorded after it); an unsaved form changes nothing', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  // the same day: nothing earlier to compare with yet
  await go(page, '/ask');
  const first = await askQ(page, 'What changed since yesterday?');
  await expect(first).toHaveAttribute('data-type', 'unsupported');
  // a purchase recorded after the day's figure was saved; a second one typed but cancelled (never saved)
  await go(page, '/');
  await addExpense(page, '55.00', 'Hardware store');
  await openFullForm(page);
  await page.getByTestId('amount').fill('99');
  await page.getByTestId('merchant').fill('Not saved');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // the next morning: reopen (locked), unlock
  await page.clock.setFixedTime(new Date('2026-09-04T09:30:00'));
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/ask');
  const e = await askQ(page, 'What changed since yesterday?');
  await expect(e.getByTestId('ask-answer')).toHaveAttribute('data-intent', 'sts_change');
  await expect(e.getByTestId('ask-headline')).toHaveText(/^Safe to Spend is \$55\.00 lower than on Thu, Sep 3 at 10:00 AM: \$[\d,]+\.\d\d now, \$[\d,]+\.\d\d then\.$/);
  await expect(e.getByTestId('ask-lines')).toContainText('Recorded balances (actual, pending included): down $55.00.');
  await expect(e.getByTestId('ask-lines')).toContainText('Sep 3: Hardware store (recorded) −$55.00');
  await expect(e.getByTestId('ask-lines')).toContainText('These changes add up to the difference.');
  await expect(e.getByTestId('ask-lines')).not.toContainText('Not saved');
  await expect(e).toContainText(STS_CHANGE.saved);
  // nothing about the figures in ordinary browser storage (the vault rows are encrypted)
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/stsSnapshots|spendable_cash|Hardware/);
});
