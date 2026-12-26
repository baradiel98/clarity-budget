import { expect, test, type Locator, type Page } from '@playwright/test';
import { toEdit, startOver } from './helpers';

/**
 * Phase 6D: spending changes on the Insights screen, through the real UI in Chromium (production build). Sample data,
 * Fri, Nov 13, 2026: October and Nov 1-13 are compared and nothing passes both thresholds (25% and $50). Importing one
 * $300.00 purchase on Oct 10 from a payee never seen before creates a change (median $0 → $300.00).
 * (Exact amounts, refunds, splits, transfers and currencies are covered by the shared and mobile tests.)
 */
const SHOTS = process.env.SHOTS_DIR;
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
async function importPurchase(page: Page) {
  await go(page, '/import');
  await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
  await page.getByTestId('import-file').setInputFiles({ name: 'oct.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n2026-10-10,HARDWARE STORE,-300.00,\n') });
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toHaveText('1 new transaction imported');
}
/** Phase 28: the figures, reasons and other choices of a finding are under its More. */
const more = (card: Locator) => card.locator('.insight-more > summary').click();
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('sample data: compared, no large change; what was compared is stated; repeated payments unchanged', async ({ page }) => {
  await sample(page);
  await go(page, '/insights');
  const s = page.getByTestId('spending');
  await expect(s.getByRole('heading', { name: 'Spending changes' })).toBeVisible();
  await expect(s.getByTestId('spending-none')).toHaveText('No large changes in recorded spending'); // one line; what was compared is a tap away
  await expect(s.getByTestId('spending-checked')).toBeHidden();
  await s.getByText('How this is compared').click();
  await expect(s.getByTestId('spending-checked')).toBeVisible();
  await expect(s.getByTestId('spending-how')).toContainText('Nothing in your recorded transactions changed by both 25% and $50.00 or more from its usual (median) level.');
  await expect(s.getByTestId('spending-checked')).toContainText('October 2026 compared with 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026). Accounts compared: Everyday Checking.');
  await expect(s.getByTestId('spending-checked')).toContainText('Nov 1-13, 2026 compared with the same days in 4 earlier months with recorded transactions (Jul 2026, Aug 2026, Sep 2026 and Oct 2026). A month in progress is checked for increases only.');
  await expect(s.getByTestId('spending-intro')).toContainText('it can’t tell a quiet month from one that wasn’t recorded');
  await expect(page.getByTestId('insights-none')).toContainText('No repeated payments found'); // Phase 6B section intact
  await expect(s.getByTestId('spending-intro')).toContainText('transfers and card payments are never spending');
});

test('a change: period, recorded amount, median, change; the transactions behind it; Transactions filter; dismiss for the session', async ({ page }) => {
  await sample(page);
  await importPurchase(page);
  const sts = await (async () => { await go(page, '/'); return page.getByTestId('safe-to-spend').innerText(); })();
  await go(page, '/insights');
  const cards = page.getByTestId('spending-insight');
  await expect(cards.first()).toBeVisible();
  const card = cards.filter({ has: page.getByTestId('spending-amount').filter({ hasText: '$300.00' }) }).first();
  await expect(card.getByTestId('spending-insight-line')).toHaveText('$300.00 in October 2026. Your usual is $0.00.');
  await expect(card.getByRole('button')).toHaveText(['View in Transactions']);
  await more(card);
  await expect(card.getByTestId('spending-sentence')).toBeVisible();
  await expect(card.getByTestId('spending-period')).toHaveText('October 2026');
  await expect(card.getByTestId('spending-median')).toHaveText('$0.00');
  await expect(card.getByTestId('spending-change')).toHaveText('+$300.00');
  await expect(card.getByTestId('spending-direction')).toHaveText('More than usual');
  await expect(card.getByTestId('spending-sentence')).toContainText('in October 2026 was $300.00, $300.00 more than the median of 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026): $0.00.');
  await expect(card.getByTestId('spending-history').locator('li')).toHaveCount(3);
  await expect(card.getByTestId('spending-accounts')).toContainText('Accounts compared: Everyday Checking.');
  await expect(card.getByTestId('spending-accounts')).toContainText('Not included: Visa Card');
  await expect(card.getByTestId('spending-evidence')).toContainText(/hardware store/i);
  await card.getByTestId('spending-evidence').getByRole('button').first().click();
  await toEdit(page, /hardware store/i);
  await expect(page.getByRole('dialog').getByTestId('merchant')).toHaveValue(/hardware store/i);
  await page.keyboard.press('Escape'); // back to its page, then out
  await expect(page.getByRole('dialog').getByTestId('tx-amount')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6d-1440-light-spending.png`, fullPage: true });
  // dismiss: hidden for the session, restorable, nothing else changes
  const before = await cards.count();
  await card.getByTestId('spending-dismiss').click();
  await expect(page.getByText(/dismissed for this session\. Nothing was deleted or changed\./)).toBeVisible();
  await expect(cards).toHaveCount(before - 1);
  await page.getByTestId('spending-restore').click();
  await expect(cards).toHaveCount(before);
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText(sts);
  // View in Transactions: the existing filter for the compared month
  await go(page, '/insights');
  await cards.filter({ has: page.getByTestId('spending-amount').filter({ hasText: '$300.00' }) }).first().getByTestId('spending-transactions').click();
  await expect(page).toHaveURL(/\/transactions\?from=2026-10-01&to=2026-10-31/);
  await expect(page.locator('main')).toContainText(/hardware store/i);
});

for (const [w, scheme] of [[320, 'dark'], [390, 'light'], [834, 'dark'], [1440, 'dark']] as const) {
  test(`${w}px ${scheme}: spending changes fit; figures stay in their cells`, async ({ page }) => {
    await sample(page, w, scheme);
    await importPurchase(page);
    await go(page, '/insights');
    const card = page.getByTestId('spending-insight').first();
    await expect(card).toBeVisible();
    await more(card);
    expect(await noSideScroll(page)).toBe(true);
    // Phase 12B: right after opening the card has no width yet (3 px, then 170); the settled layout is what counts
    const spills = () => page.locator('[data-testid="spending"] .insight-facts dd').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    await expect.poll(spills).toEqual([]);
    if (SHOTS) await page.getByTestId('spending').screenshot({ path: `${SHOTS}/6d-${w}-${scheme}-spending.png` });
  });
}
