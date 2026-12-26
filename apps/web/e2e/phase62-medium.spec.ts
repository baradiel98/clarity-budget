import { expect, test, type Page } from '@playwright/test';
import { breath, startOver, fresh, onboard, openFullForm, toDashboard, lowestContrast } from './helpers';

/** Phase 62: the review's Medium tier (M5 to M12), on the sample of Dec 26, 2026, on a phone. */
const NEG = "An amount can't be negative. Enter it without the minus sign.";
const go = (page: Page, to: string) => page.evaluate((t) => { history.pushState({}, '', t); dispatchEvent(new PopStateEvent('popstate')); }, to);
async function sample(page: Page, width = 390) {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$971.23');
}

test('M5 and M6: Can I afford this? keeps the sign, answers nothing it can’t read, and says why', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'Can I afford this?' }).first().click();
  const d = page.getByRole('dialog');
  const amount = d.getByTestId('afford-amount');
  const add = d.getByRole('button', { name: 'Add as transaction' });
  await expect(d.getByTestId('afford-why')).toHaveText('Enter an amount to see the answer.');
  for (const [typed, why] of [['-100', NEG], ['0', 'Enter an amount greater than zero.'], ['999999999.999', 'Use at most 2 decimal places, like 12.50.'], ['1000000000', 'The most you can enter is $999,999,999.99.']] as const) {
    await amount.fill('');
    await amount.pressSequentially(typed);
    await expect(amount).toHaveValue(typed);
    await expect(d).toContainText(why);
    await expect(d.getByTestId('afford-result')).toHaveCount(0);
    await expect(add).toBeDisabled();
  }
  await amount.fill('1500');
  await expect(d.getByTestId('afford-short')).toHaveText("Your balance would drop to −$328.77 on Jan 1. You'd need $328.77 to get back to zero, plus $200.00 for your minimum cash reserve: $528.77 in all.");
  await amount.fill('1000');
  await expect(d.getByTestId('afford-short')).toHaveText('Your balance would drop to $171.23 on Jan 1. That is $28.77 below your $200.00 minimum cash reserve.');
});

test('M5, M6 and M8: Add Transaction saves no negative amount, names the reason, and each error leaves with its cause', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const count = await page.getByText(/recorded transactions/).first().textContent();
  await page.keyboard.press('n');
  await page.getByTestId('qa-amount').fill('-5');
  await page.getByTestId('qa-save').click();
  await expect(page.getByTestId('qa-error')).toHaveText(NEG);
  await page.getByTestId('qa-amount').fill('5');
  await expect(page.getByTestId('qa-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await breath(page);
  await openFullForm(page);
  const amount = page.getByTestId('amount'), merchant = page.getByTestId('merchant');
  await amount.fill('-5');
  await page.getByTestId('save-tx').click();
  await expect(amount).toHaveAccessibleDescription(NEG);
  await expect(merchant).toHaveAttribute('aria-invalid', 'true');
  await amount.fill('10.005');
  await expect(amount).toHaveAccessibleDescription(/use at most 2 decimal places/);
  // corrected one at a time: that field alone is cleared, at once
  await amount.fill('10.50');
  await expect(amount).not.toHaveAttribute('aria-invalid', 'true');
  await expect(merchant).toHaveAttribute('aria-invalid', 'true');
  await merchant.fill('Corner Bistro');
  await expect(page.getByRole('dialog').locator('[aria-invalid=true], .error-text')).toHaveCount(0);
  await page.keyboard.press('Escape');
  page.once('dialog', (x) => void x.accept());
  await go(page, '/transactions');
  await expect(page.getByText(/recorded transactions/).first()).toHaveText(count!);
});

test('M7: in the sample the address and the page always agree', async ({ page }) => {
  // a deep address with nothing to show there: the start, and the address says so
  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00'));
  await page.goto('/transactions');
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  // a reload stays in the sample, on the same page, and says that the sample started over
  await go(page, '/transactions');
  await page.reload();
  await expect(page.locator('.demo-banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions');
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByText('The page was reloaded, so the sample data started over. Changes you made to it were not kept.')).toBeVisible();
  // an address that leads nowhere
  await go(page, '/nope');
  await expect(page.getByTestId('not-found')).toContainText('Page not found');
  await page.getByRole('button', { name: 'Go to Home' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/budget');
  await page.getByRole('button', { name: 'Exit demo' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
  // the same without the sample
  await page.goto('/nope');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await page.getByRole('button', { name: 'Go to the start page' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
});

test('M7: the site’s own address, opened afresh in the same tab, is the start page', async ({ page }) => {
  // no fixed clock here: it hides how the page was opened
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.locator('.demo-banner')).toBeVisible();
  await go(page, '/budget');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
});

test('M7: a real vault is as before: a reload asks for the passphrase and keeps the address', async ({ page }) => {
  await fresh(page); await onboard(page); await toDashboard(page);
  await go(page, '/transactions');
  await page.reload();
  await expect(page.getByLabel('Passphrase', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/transactions$/);
});

test('M9: a part of a split can be corrected in the draft, and is checked against the total as it is typed', async ({ page }) => {
  await sample(page);
  await go(page, '/capture');
  await page.getByTestId('capture-text').fill('Yesterday $120 at Costco: $70 groceries, $30 household');
  await page.getByTestId('capture-read').click();
  const issues = page.locator('.draft-issues');
  await expect(issues).toContainText('The parts add up to $100.00, but the total is $120.00.');
  const part = page.getByRole('textbox', { name: 'Amount for household' });
  await part.fill('40');
  await expect(issues).toContainText('The parts add up to $110.00, but the total is $120.00.');
  await part.fill('-50');
  await expect(page.locator('.draft-splits')).toContainText(NEG);
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
  await part.fill('50');
  await expect(issues).not.toContainText('add up to');
  await page.locator('.split-line').nth(1).locator('select').selectOption({ label: 'Shopping' });
  await expect(page.getByTestId('approve-all')).toHaveText(/Approve all 1/); // ready; the sample itself saves no drafts
  await expect(page.locator('body')).not.toContainText('Who was it with?');
});

test('M9: the corrected parts are what a real vault saves', async ({ page }) => {
  await fresh(page); await onboard(page); await toDashboard(page);
  await go(page, '/capture');
  await page.getByTestId('capture-text').fill('Today $120 at Costco: $70 groceries, $30 household');
  await page.getByTestId('capture-read').click();
  const approve = page.getByRole('button', { name: 'Approve', exact: true });
  await expect(approve).toBeDisabled();
  await page.getByRole('textbox', { name: 'Amount for household' }).fill('50');
  await page.locator('.split-line').nth(1).locator('select').selectOption({ label: 'Shopping' });
  await approve.click();
  await expect(page.getByTestId('draft')).toHaveCount(0);
  await go(page, '/reports');
  const rows = page.getByTestId('report-category');
  await expect(rows.filter({ hasText: 'Groceries' })).toContainText('$70.00');
  await expect(rows.filter({ hasText: 'Shopping' })).toContainText('$50.00');
});

test('M10: paid before it is due is said before saving, and the due date is one press away', async ({ page }) => {
  await sample(page);
  await page.locator('.nx-row').last().click();
  const d = page.getByRole('dialog', { name: 'Record Savings' });
  await expect(d.getByTestId('mark-paid-early')).toContainText('This is due Dec 31. You are recording it as paid early, today (Dec 26).');
  await expect(d.getByTestId('save-tx')).toContainText('Save as paid early');
  await d.getByTestId('mark-paid-use-due').click();
  await expect(d.locator('input[type=date]')).toHaveValue('2026-12-31');
  await expect(d.getByTestId('mark-paid-early')).toHaveCount(0);
  await expect(d.getByTestId('save-tx')).not.toContainText('early');
});

test('M10: a planned expense starts without a date, says it happens once, and offers no repeat words', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  await page.getByRole('button', { name: 'Planned expense' }).first().click();
  const d = page.getByRole('dialog');
  await expect(d.locator('input[type=date]')).toHaveValue('');
  await expect(d).toContainText('The day you expect to pay. It happens once and does not repeat.');
  await expect(d).not.toContainText(/every time|Varies/);
  await d.getByRole('button', { name: 'Estimate', exact: true }).click();
  await expect(d).toContainText('Counted as you enter it, and shown as an estimate.');
  await d.getByTestId('recurring-save').click();
  await expect(d).toContainText('Choose a date.');
  await d.locator('input[type=date]').fill('2027-01-10');
  await expect(d).not.toContainText('Choose a date.');
});

for (const motion of ['no-preference', 'reduce'] as const) test(`M11: Reports is right at first sight (${motion}): figures under the bars, the line level with its bar, shares that add up to 100`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: motion });
  await sample(page);
  await go(page, '/reports');
  const bars = page.locator('.bars.r21 .bar');
  await bars.first().waitFor({ state: 'attached' });
  const heights = () => bars.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  const first = await heights();
  expect(first).toHaveLength(12);
  expect(Math.max(...first)).toBe(184); // full height at once, none growing from zero
  await page.waitForTimeout(600);
  expect(await heights()).toEqual(first);
  await expect(page.locator('.bar-labels .on')).toHaveText('Dec$3,720$2,058');
  const level = await page.evaluate(() => document.querySelector('.bar-guide')!.getBoundingClientRect().top - document.querySelector('.bar-col.on .bar.out')!.getBoundingClientRect().top);
  expect(Math.abs(level)).toBeLessThan(2);
  const shares = (await page.locator('[data-testid=report-category] .pct').allInnerTexts()).map((t) => Number.parseInt(t, 10));
  expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
  // on paper too
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.bar-labels .on')).toBeVisible();
  expect(Math.min(...await heights())).toBeGreaterThan(60);
});

test('M11: twelve months fit a phone: two rows, every figure whole, 4.5:1 or more', async ({ page }) => {
  for (const [width, scheme] of [[360, 'light'], [390, 'dark'], [440, 'light']] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await startOver(page);
    await sample(page, width);
    await go(page, '/reports');
    await page.getByRole('button', { name: '12 months' }).or(page.getByRole('radio', { name: '12 months' })).first().click();
    await expect(page.locator('.bar-band')).toHaveCount(2);
    await expect(page.locator('.bar-labels > span')).toHaveCount(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('.bar-labels b')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
    await page.locator('.bar-labels').last().scrollIntoViewIfNeeded();
    for (const w of await lowestContrast(page, '.bar-labels')) expect.soft(w.low, `${width} ${scheme} ${w.text}`).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe('Spanish', () => {
  test.use({ locale: 'es-MX' });
  test('“Entretenimiento” stays on one line on its Budget tile', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-26T10:00:00'));
    for (const width of [360, 390, 440]) {
      await page.setViewportSize({ width, height: 844 });
      await startOver(page);
      await page.goto('/');
      await page.locator('.wl-demo').first().click();
      await expect(page.locator('.demo-banner')).toBeVisible();
      await go(page, '/budget');
      const lines = await page.locator('.ltile .name button', { hasText: 'Entretenimiento' }).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
      expect(lines, String(width)).toBe(1);
    }
  });
});
