import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Full-balance card payments on the same day pay the card debt once (fixed 2026-11-16), through the real UI in Chromium
 * (production build). Sample data: the Visa owes $253.41; "Card payment" (monthly on the 25th, full balance) is never
 * recorded. On Sat, Dec 26 both the Nov 25 and Dec 25 payments are overdue and counted today: the Nov 25 one pays the
 * $253.41, the Dec 25 one $0, listed with "Covered by an earlier full-balance payment" (never as −$0.00).
 */
const NOTE = 'Covered by an earlier full-balance payment';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, at: string, width = 1440) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await page.clock.setFixedTime(new Date(at));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

for (const w of [1440, 390]) {
  test(`${w}px · Dec 26: Planning lists both payments, the later one at $0.00 with its note; Day details explains it`, async ({ page }) => {
    await sample(page, '2026-12-26T10:00:00', w);
    await go(page, '/planning');
    const today = page.getByTestId('tl-day').filter({ has: page.getByRole('button', { name: /^Day details: Sat, Dec 26,/ }) });
    const pays = today.getByTestId('tl-item').filter({ has: page.locator('.tl-name', { hasText: 'Card payment' }) }); // by its name: a card item's note names the payment too
    await expect(pays).toHaveCount(2);
    await expect(pays.nth(0)).toContainText('−$253.41');
    await expect(pays.nth(1)).toContainText(NOTE);
    await expect(pays.nth(1).locator('.tl-amt')).toHaveText('$0.00');
    await expect(page.locator('main')).not.toContainText('−$0.00');
    // the catch-up review keeps both, the later one with the note and no "≈" or card wording
    const rows = page.getByTestId('catch-up-row').filter({ hasText: NOTE });
    await expect(rows).toHaveCount(1);
    await expect(rows.locator('.catchup-amt')).toHaveText('$0.00');
    await expect(rows).not.toContainText('Charged to a card');
    await page.getByRole('button', { name: 'Day details: Sat, Dec 26, All spendable cash' }).click();
    await expect(page.getByRole('dialog')).toContainText(NOTE);
  });
}

test('Dec 26 · Visa view: owed $253.41 at the start, $0 after the one payment, then the overdue Dec 9 Streaming charge (not in credit)', async ({ page }) => {
  await sample(page, '2026-12-26T10:00:00');
  await go(page, '/planning');
  await page.getByTestId('ledger-scope').selectOption({ label: 'Visa Card' });
  const today = page.getByTestId('tl-day').first();
  await expect(today.getByTestId('tl-day-range')).toContainText('$253.41');
  await expect(today.getByTestId('tl-item').filter({ hasText: NOTE })).toHaveCount(1);
  // ends owing the overdue Streaming charge counted today (charges after payments, as before): $15.49, not in credit
  await expect(today.getByTestId('tl-day-end')).toContainText('Owed $15.49');
});

test('Dec 25 · due today with Nov 25 unrecorded: Home lists the $0 one with its note, never as −$0.00', async ({ page }) => {
  await sample(page, '2026-12-25T10:00:00');
  const up = page.getByTestId('upcoming');
  await expect(up.getByTestId('covered-earlier')).toHaveText(NOTE);
  await expect(page.locator('main')).not.toContainText('−$0.00');
});
