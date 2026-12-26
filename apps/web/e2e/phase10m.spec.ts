import { expect, test, type Page } from '@playwright/test';
import { fresh, PASS, toDashboard, openDetails, startOver } from './helpers';

/**
 * Phase 10M in Chromium (production build, sample data, Fri, Nov 13, 2026): Balance by day ("Your bank should show").
 * Hand-checked from the sample's Everyday Checking (opened Oct 14 with $1,000.00 relative to Nov 13; see
 * packages/data/test/phase10m-balance-day.test.ts for the same figures on Dec 15):
 *   end of Nov 6 $2,971.76 · Nov 7 Trader Joe’s −52.33 → $2,919.43 · Nov 10 Shell −48.20 → $2,871.23 (today).
 *   Projected: Nov 18 Electricity ≈ −91.40 → $2,779.83 · Nov 19 Paycheck +1,860.00 → $4,639.83 (as Planning shows).
 */
async function sample(page: Page, width = 390) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

test('Home → Balance details → Balance by day: today’s balances, posted and pending; the days before, with a running balance', async ({ page }) => {
  await sample(page);
  await openDetails(page);
  await page.getByTestId('home-by-day').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Balance by day' })).toBeVisible();
  await expect(page.getByTestId('bd-kind')).toContainText('Recorded');
  await expect(page.getByTestId('bd-cash')).toHaveText('$2,871.23');
  const accts = page.getByTestId('bd-accounts');
  await expect(accts.locator('.tr')).toHaveText([/Everyday Checking.*\$2,871\.23None/, /Savings.*\$5,200\.00None/]); // no credit card: money owed is not money in the bank
  await expect(accts).not.toContainText('Visa');
  const rows = page.getByTestId('bd-days').getByTestId('bd-row');
  await expect(rows).toHaveText([/Nov 7Trader Joe’s−\$52\.33\$2,919\.43/, /Nov 10Shell−\$48\.20\$2,871\.23/, /Nov 13no change—\$2,871\.23/]);
  await expect(page.getByTestId('bd-days')).toContainText('Nov 6end of the day—$2,971.76');
});

test('a future day is marked Projected and built from the schedule; “Matches my bank?” opens Update balance today', async ({ page }) => {
  await sample(page);
  await page.evaluate(() => { history.pushState({}, '', '/balance'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByRole('button', { name: 'Matches my bank?' }).click();
  await expect(page.getByRole('dialog')).toContainText('Everyday Checking');
  await page.keyboard.press('Escape');
  await page.getByTestId('bd-date').fill('2026-11-19');
  await expect(page.getByTestId('bd-kind')).toContainText('Projected');
  await expect(page.getByRole('button', { name: 'Matches my bank?' })).toHaveCount(0); // only today can be checked against the bank
  await expect(page.getByTestId('bd-cash')).toHaveText('$4,639.83');
  await expect(page.getByTestId('bd-days').getByTestId('bd-row')).toHaveText([/Nov 18Electricity \(estimated\)−\$91\.40\$2,779\.83/, /Nov 19Paycheck\+\$1,860\.00\$4,639\.83/]);
  // before the accounts were opened nothing is guessed
  await page.getByTestId('bd-date').fill('2026-09-01');
  await expect(page.getByTestId('bd-cash-none')).toContainText('Not known for this day');
});

test('Planning links to Balance by day; no sideways scroll at 320–1440 px', async ({ page }) => {
  await sample(page, 1440);
  await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByTestId('plan-by-day').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Balance by day' })).toBeVisible();
  for (const w of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    // after a resize Chromium briefly keeps the old layout: wait for it to settle, then require no sideways scroll
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `${w}` }).toBeLessThanOrEqual(0);
  }
});

/**
 * Paychecks, hand-checked on Fri, Nov 13, 2026: the sample's "Paycheck" every 2 weeks → Nov 19, Dec 3, Dec 17.
 * Adding "Wife's paycheck", $1,450.00 twice a month on the 5th and 20th (weekend: keep the date, the default) →
 * Fri, Nov 20, Sat, Dec 5, Sun, Dec 20.
 */
test('two paychecks: add the second, see its next paydays before saving, then both listed in date order', async ({ page }) => {
  await sample(page, 1440);
  await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByTestId('add-paycheck').click();
  const dlg = page.getByRole('dialog', { name: 'Add income' });
  await dlg.getByLabel('Name').fill('Wife’s paycheck');
  await dlg.getByLabel('Amount', { exact: true }).first().fill('1450');
  await dlg.getByLabel('How often').selectOption('twice');
  await dlg.getByLabel('First day').selectOption('5');
  await dlg.getByLabel('Second day').selectOption('20');
  await expect(dlg.getByLabel('If it falls on a weekend')).toHaveValue('none'); // owner: keep the date by default
  await expect(dlg.getByTestId('schedule-preview')).toHaveText('Next paydays: Fri, Nov 20 · Sat, Dec 5 · Sun, Dec 20');
  await dlg.getByLabel('If it falls on a weekend').selectOption('before');
  await expect(dlg.getByTestId('schedule-preview')).toHaveText('Next paydays: Fri, Nov 20 · Fri, Dec 4 · Fri, Dec 18');
  await dlg.getByLabel('If it falls on a weekend').selectOption('none');
  await dlg.getByTestId('recurring-save').click();
  await expect(dlg).toHaveCount(0);
  const next = page.getByTestId('next-paydays').locator('.tr');
  await expect(next).toHaveText([
    // Phase 14: each payday also says how far away it is (from Fri, Nov 13)
    /Thu, Nov 19Paycheck · In 6 days\+\$1,860\.00/, /Fri, Nov 20Wife’s paycheck · In 7 days\+\$1,450\.00/, /Thu, Dec 3Paycheck · In 20 days\+\$1,860\.00/,
    /Sat, Dec 5Wife’s paycheck · In 22 days\+\$1,450\.00/, /Thu, Dec 17Paycheck · In 34 days\+\$1,860\.00/, /Sun, Dec 20Wife’s paycheck · In 37 days\+\$1,450\.00/,
  ]);
  // and Balance by day counts both: Nov 19 +1,860.00 → $4,639.83, Nov 20 +1,450.00 → $6,089.83
  await page.getByTestId('plan-by-day').click();
  await page.getByTestId('bd-date').fill('2026-11-20');
  await expect(page.getByTestId('bd-cash')).toHaveText('$6,089.83');
  await expect(page.getByTestId('bd-days').getByTestId('bd-row').last()).toHaveText(/Nov 20Wife’s paycheck\+\$1,450\.00\$6,089\.83/);
});

/** Budget ring tabs (hand-checked in packages/data/test/phase10m-budget-ring.test.ts): Planned $960.00, Left $720.75. */
test('Budget: the ring switches between Planned, Spent and Left; the month is also a dropdown', async ({ page }) => {
  await sample(page);
  await page.evaluate(() => { history.pushState({}, '', '/budget'); dispatchEvent(new PopStateEvent('popstate')); });
  const ring = page.getByTestId('spending-ring');
  await expect(page.getByTestId('ring-tab-spent')).toHaveAttribute('aria-selected', 'true'); // Where it went stays the default
  await expect(ring.getByTestId('ring-total')).toHaveText('$1,723.73');
  await page.getByTestId('ring-tab-planned').click();
  await expect(page.getByRole('heading', { name: 'How it’s planned' })).toBeVisible();
  await expect(ring.getByTestId('ring-total')).toHaveText('$960.00');
  await expect(ring).toContainText('budgeted');
  await expect(ring.locator('.ring-list').first().locator('.ring-row')).toHaveText([/Groceries47% of the budget\$450\.00/, /Dining out19% of the budget\$180\.00/, /Transport19% of the budget\$180\.00/, /Shopping10% of the budget\$100\.00/, /Entertainment5% of the budget\$50\.00/]);
  await page.getByTestId('ring-tab-left').click();
  await expect(ring.getByTestId('ring-total')).toHaveText('$720.75'); // the same as Left to spend
  await expect(page.getByTestId('budget-left')).toHaveText('$720.75');
  await page.getByTestId('budget-month-select').selectOption('2026-10');
  await expect(page.locator('.month-nav .label')).toHaveText('October 2026');
});

test('the first question asks for today’s balance and names the date; Balance by day starts there and knows nothing before', async ({ page }) => {
  await fresh(page); // Thu, Sep 3, 2026
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
  await page.getByRole('button', { name: "I've saved it" }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much is in your checking account today?');
  await expect(page.getByTestId('onb-today')).toHaveText('Today, Thu, Sep 3');
  await page.getByLabel('Current checking balance').fill('1200');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Next payday').fill('2026-09-12');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('overview-month-end')).toBeVisible();
  await toDashboard(page);
  await openDetails(page);
  await page.getByTestId('home-by-day').click();
  await expect(page.getByTestId('bd-cash')).toHaveText('$1,200.00');
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByTestId('bd-cash-none')).toBeVisible();
});
