import { expect, test, type Locator, type Page } from '@playwright/test';
import { openFullForm, toEdit, startOver } from './helpers';

/**
 * Phase 6E: unusual activity on the Insights screen, through the real UI in Chromium (production build). Sample data,
 * Fri, Nov 13, 2026: nothing unusual. Then an imported "WHOLE FOODS #123" purchase of $250.00 (the sample's Whole Foods
 * purchases are $60–$75; the bank's store number doesn't make it a new payee) and the same $28.00 Cinema purchase
 * entered twice by hand. (Exact thresholds, refunds, splits, transfers and currencies: shared and mobile tests.)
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
async function addCinema(page: Page, again = false) {
  await openFullForm(page, () => page.getByRole('button', { name: 'Add Transaction' }).first().click());
  const d = page.getByRole('dialog');
  await d.getByTestId('amount').fill('28');
  await d.getByTestId('merchant').fill('Cinema');
  await d.getByTestId('save-tx').click();
  // the existing duplicate warning asks first; the user chooses to add it anyway
  if (again) {
    await expect(d).toContainText('A $28.00 transaction at Cinema on this date already exists.');
    for (let i = 0; i < 3 && (await page.getByRole('dialog').count()) > 0; i++) { await d.getByTestId('save-tx').click(); await page.waitForTimeout(650); } // "Save anyway"; a press sooner is the same double-click (the QA review)
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function setUp(page: Page) {
  await go(page, '/import');
  await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
  await page.getByTestId('import-file').setInputFiles({ name: 'nov.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n2026-11-12,WHOLE FOODS #123,-250.00,\n') });
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toHaveText('1 new transaction imported');
  await go(page, '/');
  await addCinema(page);
  await addCinema(page, true);
}
/** Phase 28: the figures, reasons and other choices of a finding are under its More. */
const more = (card: Locator) => card.locator('.insight-more > summary').click();
const finding = (page: Page, kind: string) => page.getByTestId('unusual-insight').filter({ has: page.getByTestId('unusual-kind').filter({ hasText: kind }) });

test('sample data: nothing unusual; the other Insights sections are unchanged', async ({ page }) => {
  await sample(page);
  await go(page, '/insights');
  const u = page.getByTestId('unusual');
  await expect(u.getByRole('heading', { name: 'Unusual activity' })).toBeVisible();
  await expect(u.getByTestId('unusual-none')).toHaveText('Nothing unusual in your recent records'); // one line; what was checked is a tap away
  await expect(u.getByTestId('unusual-intro')).toBeHidden();
  await u.getByText('How this is compared').click();
  await expect(u.getByTestId('unusual-intro')).toBeVisible();
  await expect(u).toContainText('Nothing recorded in the last 60 days stands out from your recorded history, and no possible duplicates were found.');
  await expect(u.getByTestId('unusual-intro')).toContainText('This doesn’t mean anything is wrong');
  await expect(page.getByTestId('insights-none')).toBeVisible(); // repeated payments (6B)
  await expect(page.getByTestId('spending-none')).toBeVisible(); // spending changes (6D)
});

test('an unusually large purchase and a possible duplicate: reason, baseline, history, open, dismiss; figures unchanged', async ({ page }) => {
  await sample(page);
  await setUp(page);
  const sts = await page.getByTestId('safe-to-spend').innerText();
  await go(page, '/insights');
  const dup = finding(page, 'Possible duplicate');
  await expect(dup).toHaveCount(1);
  await expect(dup.getByTestId('unusual-insight-line')).toHaveText('Recorded 2 times on Fri, Nov 13, $28.00 each. They may be separate purchases.');
  await expect(dup.getByRole('button')).toHaveText(['Open transaction']);
  await more(dup);
  await expect(dup.getByTestId('unusual-reason')).toBeVisible();
  await expect(dup.getByTestId('unusual-amount')).toHaveText('$28.00');
  await expect(dup.getByTestId('unusual-reason')).toContainText('only you can tell');
  const large = finding(page, 'Unusually large');
  await expect(large).toHaveCount(1);
  await expect(large.getByRole('heading', { level: 3 })).toHaveText(/whole foods/i);
  await expect(large.getByTestId('unusual-insight-line')).toHaveText('$250.00 on Thu, Nov 12, more than you usually spend here.');
  await expect(large.getByTestId('unusual-amount')).toHaveText('$250.00');
  await expect(large.getByTestId('unusual-date')).toHaveText('Thu, Nov 12');
  await expect(large.getByTestId('unusual-reason')).toContainText('Unusually large compared with your recorded history: $250.00 is');
  await expect(page.locator('[data-testid="unusual"]')).not.toContainText(/fraud|unauthori|suspicious/i);
  await expect(finding(page, 'Large first purchase')).toHaveCount(0); // a store number doesn't make a new payee
  await more(large);
  await expect(large.getByRole('heading', { name: 'How this was compared' })).toBeVisible();
  await expect(large.getByTestId('unusual-baseline')).toContainText(/^Median of \d+ earlier purchases: \$/);
  await expect(large.getByTestId('unusual-evidence').locator('li').first()).toContainText('This purchase');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6e-1440-light-unusual.png`, fullPage: true });
  await large.getByTestId('unusual-open').click();
  await toEdit(page, /whole foods/i);
  await expect(page.getByRole('dialog').getByTestId('merchant')).toHaveValue(/whole foods/i);
  await page.keyboard.press('Escape'); // back to its page, then out
  await expect(page.getByRole('dialog').getByTestId('tx-amount')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // dismiss for the session; restore; nothing else changes
  await dup.getByTestId('unusual-dismiss').click();
  await expect(page.getByText(/dismissed for this session\. Nothing was deleted or changed\./)).toBeVisible();
  await expect(finding(page, 'Possible duplicate')).toHaveCount(0);
  await page.getByTestId('unusual-restore').click();
  await expect(finding(page, 'Possible duplicate')).toHaveCount(1);
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText(sts);
});

for (const [w, scheme] of [[320, 'light'], [390, 'dark'], [834, 'light'], [1440, 'dark']] as const) {
  test(`${w}px ${scheme}: unusual activity fits; figures and actions stay in the card`, async ({ page }) => {
    await sample(page, w, scheme);
    await setUp(page);
    await go(page, '/insights');
    await expect(finding(page, 'Unusually large')).toHaveCount(1);
    for (const c of await page.getByTestId('unusual-insight').all()) await more(c);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const c of await page.getByTestId('unusual-insight').all()) {
      const box = (await c.boundingBox())!;
      for (const id of ['unusual-amount', 'unusual-dismiss']) {
        const b = (await c.getByTestId(id).boundingBox())!;
        expect(b.x >= box.x - 0.5 && b.x + b.width <= box.x + box.width + 0.5).toBe(true);
      }
    }
    if (SHOTS) await page.getByTestId('unusual').screenshot({ path: `${SHOTS}/6e-${w}-${scheme}-unusual.png` });
  });
}
