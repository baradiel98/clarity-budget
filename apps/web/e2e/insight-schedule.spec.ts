import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';
import { buildDemoWorkspace } from '@clarity/data';
import { detectRecurringPayments, SCHEDULE_PROPOSAL_UI, scheduleProposal } from '@clarity/insights';
import { centsToDecimalString } from '@clarity/shared';

/**
 * Phase 8D on the web (production build, sample data, Thu Nov 19, 2026, Chromium; the sample has no repeated payment detected before then): Insights › Add to Planning opens the
 * Planning form prefilled from the repeated payment (Bookshop); nothing is added until Save; Cancel adds nothing; after
 * Save the payee is counted as scheduled and the item is in Planning. The form's values are the shared proposal's.
 */
const CLOCK = new Date('2026-11-19T10:00:00');
const TODAY = '2026-11-19';
const demo = buildDemoWorkspace(TODAY, CLOCK.getTime());
const input = { transactions: demo.transactions, accounts: demo.accounts, recurring: demo.recurring, today: TODAY };
const bookshop = scheduleProposal(detectRecurringPayments(input).patterns.find((p) => p.merchant === 'Bookshop')!.id, input)!;
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440) {
  await page.clock.setFixedTime(CLOCK);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,352.82');
  await go(page, '/insights');
}
const card = (page: Page) => page.getByTestId('insight').filter({ hasText: 'Bookshop' });

test('the shared proposal for the sample Bookshop payments: a varying amount (an estimate), monthly, next after the latest payment', () => {
  // hand-checked against Insights: $24.50 to $31.80, typically $28.92; latest payment Nov 10. The older payments were from
  // Everyday Checking and the latest from the Visa Card, so no account is guessed: the user chooses.
  expect(bookshop).toMatchObject({ name: 'Bookshop', kind: 'bill', accountId: null, amount: { type: 'variable', cents: 2892 }, freq: 'monthly', nextDate: '2026-12-10' });
  expect(bookshop.notes).toContain('The payments came from more than one account: choose the one it is paid from.');
});

test('Add to Planning: prefilled, editable, Cancel adds nothing; Save adds one item; the finding is then counted as scheduled', async ({ page }) => {
  await sample(page);
  const scheduledBefore = await page.getByTestId('insights-already-scheduled').textContent();
  await card(page).getByTestId('insight-add-planning').click();
  const dlg = page.getByRole('dialog', { name: SCHEDULE_PROPOSAL_UI.title });
  await expect(dlg.getByTestId('proposal-intro')).toContainText(SCHEDULE_PROPOSAL_UI.intro);
  await expect(dlg.getByTestId('proposal-notes').locator('li')).toHaveText(bookshop.notes);
  await expect(dlg.getByLabel('Name')).toHaveValue('Bookshop');
  await expect(dlg.getByLabel('Name')).toBeFocused();
  await expect(dlg.getByRole('button', { name: 'Varies (estimate)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dlg.getByLabel('Amount', { exact: true })).toHaveValue(centsToDecimalString(bookshop.amount.cents));
  await expect(dlg.getByLabel('How often')).toHaveValue('monthly');
  await expect(dlg.getByLabel('Next date')).toHaveValue('2026-12-10');
  await expect(dlg.getByLabel('Paid from')).toHaveValue(''); // nothing guessed
  await expect(dlg.getByLabel('Paid from').locator('option:checked')).toHaveText('Choose…');
  // Cancel: nothing added, the finding stays
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText(SCHEDULE_PROPOSAL_UI.cancelled)).toBeVisible();
  await expect(card(page)).toHaveCount(1);
  await go(page, '/planning');
  await expect(page.getByRole('region', { name: 'Bills & subscriptions' })).not.toContainText('Bookshop');
  // again: a rename shows the note; back to the payee's name; change the amount and the day; Save
  await go(page, '/insights');
  await card(page).getByTestId('insight-add-planning').click();
  await dlg.getByLabel('Name').fill('Reading');
  await expect(dlg.getByTestId('proposal-renamed')).toHaveText(SCHEDULE_PROPOSAL_UI.renamed('Bookshop'));
  await dlg.getByLabel('Name').fill('Bookshop');
  await expect(dlg.getByTestId('proposal-renamed')).toHaveCount(0);
  await dlg.getByLabel('Amount', { exact: true }).fill('30');
  await dlg.getByLabel('Next date').fill('2026-12-11');
  // without an account it is refused, nothing added
  await dlg.getByTestId('recurring-save').click();
  await expect(dlg).toContainText('Choose the account it is paid from.');
  await dlg.getByLabel('Paid from').selectOption({ label: 'Visa Card' });
  await dlg.getByTestId('recurring-save').click();
  await expect(page.getByText(SCHEDULE_PROPOSAL_UI.saved('Bookshop'))).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId('insights-already-scheduled')).not.toHaveText(scheduledBefore!);
  await go(page, '/planning');
  const bills = page.getByRole('region', { name: 'Bills & subscriptions' });
  await expect(bills).toContainText('Bookshop');
  await expect(bills).toContainText('Monthly on the 11th');
});

test('phone width: the action and the form fit without horizontal scrolling', async ({ page }) => {
  await sample(page, 390);
  await card(page).getByTestId('insight-add-planning').click();
  await expect(page.getByRole('dialog', { name: SCHEDULE_PROPOSAL_UI.title })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
