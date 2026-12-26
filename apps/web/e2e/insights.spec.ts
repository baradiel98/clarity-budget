import { expect, test, type Locator, type Page } from '@playwright/test';
import { toEdit, startOver } from './helpers';

/**
 * Phase 6B: the Insights screen through the real UI in Chromium (production build). Sample data (Fri, Nov 13, 2026) has
 * no repeated payment of its own; a statement import adds two:
 *   City Gym   $45.00 on Aug 3, Sep 3, Oct 3, Nov 3  → monthly, 4 payments: Likely, $45.00
 *   Lunch Club $12.00, $15.50, $13.00 on Oct 23, 30, Nov 6 → weekly, 3 payments: Possible, $12.00 to $15.50, typically $13.00
 * (A non-base-currency account can't be created in the web app's UI; currency separation is covered by the shared
 * and mobile tests.)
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
const CSV = [
  '2026-08-03,CITY GYM,-45.00,', '2026-09-03,CITY GYM,-45.00,', '2026-10-03,CITY GYM,-45.00,', '2026-11-03,CITY GYM,-45.00,',
  '2026-10-23,LUNCH CLUB,-12.00,', '2026-10-30,LUNCH CLUB,-15.50,', '2026-11-06,LUNCH CLUB,-13.00,',
].join('\n') + '\n';
async function importPatterns(page: Page) {
  await go(page, '/import');
  await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
  await page.getByTestId('import-file').setInputFiles({ name: 'gym.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n' + CSV) });
  await page.getByTestId('to-review').click();
  await expect(page.getByTestId('import-count')).toHaveText('7 selected');
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
  await go(page, '/');
}
const insight = (page: Page, payee: RegExp) => page.getByTestId('insight').filter({ has: page.getByRole('heading', { name: payee }) });
/** Phase 28: the figures, reasons and other choices of a finding are under its More. */
const more = (card: Locator) => card.locator('.insight-more > summary').click();
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('sample data alone: Insights is in the sidebar; nothing new is found, the scheduled payees are not listed; Home has no Insights line', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('home-insights')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Insights' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Insights' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('insights-none')).toHaveText('No repeated payments found, apart from 4 already in your schedule');
  await expect(page.getByTestId('insights-already-scheduled')).toBeHidden();
  await page.getByTestId('insights-how').locator('summary').click();
  await expect(page.getByTestId('insights-already-scheduled')).toBeVisible();
  await expect(page.getByTestId('insights-already-scheduled')).toHaveText('4 other repeated payees are not listed: their payments are already linked to, or named like, an item in your schedule.');
  await expect(page.getByTestId('insights-intro')).toContainText('Clarity looks only at what you have recorded or imported');
  await expect(page.getByTestId('insights-boundary')).toHaveText('Insights never change your balances, Safe to Spend, Planning or What-if on their own. Nothing is added to your schedule unless you choose Add to Planning and save it.'); // Phase 8D: Add to Planning
  await expect(page.getByTestId('insight')).toHaveCount(0);
});

test('Likely and Possible, the facts, why and the supporting payments; open one; view them in Transactions', async ({ page }) => {
  await sample(page);
  await importPatterns(page);
  // Home: one concise entry (Phase 8F: its own compact row after the overview)
  // Phase 11B: one link row in its own group; "View Insights" is spoken, not shown
  await expect(page.getByTestId('home-insights')).toHaveText('2 repeated payments found in your recordsView Insights');
  await expect(page.getByTestId('home-insights').locator('.grow')).toHaveText('2 repeated payments found in your records');
  await page.getByTestId('home-insights').getByRole('button', { name: '2 repeated payments found in your records View Insights' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();

  const gym = insight(page, /City Gym/i);
  await expect(page.getByTestId('insights-likely').getByTestId('insight')).toHaveCount(1);
  await expect(page.getByTestId('insights-possible').getByTestId('insight')).toHaveCount(1);
  await expect(gym.getByTestId('insight-confidence')).toHaveText('Likely');
  await expect(page.getByTestId('repeated').getByRole('heading', { level: 2 })).toHaveText('Repeated payments · 2');
  // closed: the plain sentence and one button; the rest is under More
  await expect(gym.getByTestId('insight-line')).toHaveText('$45.00 every month. Last paid Nov 3.');
  await expect(gym.getByRole('button')).toHaveText(['Add to Planning']);
  await expect(gym.getByTestId('insight-amount')).toBeHidden();
  await more(gym);
  await expect(gym.getByTestId('insight-amount')).toBeVisible();
  await expect(gym.getByTestId('insight-amount')).toHaveText('$45.00');
  await expect(gym.getByTestId('insight-frequency')).toHaveText('Every month');
  await expect(gym.getByTestId('insight-last')).toHaveText('Tue, Nov 3');
  await expect(gym.getByTestId('insight-count')).toHaveText('4');
  const lunch = insight(page, /Lunch Club/i);
  await expect(lunch.getByTestId('insight-line')).toHaveText('Every week, $12.00 to $15.50, typically $13.00. Last paid Nov 6.');
  await more(lunch);
  await expect(lunch.getByTestId('insight-amount')).toBeVisible();
  await expect(lunch.getByTestId('insight-confidence')).toHaveText('Possible');
  await expect(lunch.getByTestId('insight-amount')).toHaveText('$12.00 to $15.50, typically $13.00');
  await expect(lunch.getByTestId('insight-frequency')).toHaveText('Every week');
  await expect(page.locator('main')).not.toContainText(/subscription|\bbills?\b/i);

  await expect(gym.getByRole('heading', { name: 'Why Clarity found this' })).toBeVisible();
  await expect(gym.getByTestId('insight-why')).toContainText('about a month apart (31, 30, 31 days between them), for about the same amount each time. It is listed as Likely: 4 payments in a row at the same rhythm.');
  const rows = gym.getByTestId('insight-evidence').locator('li');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Nov 3');
  await expect(rows.first()).toContainText('Everyday Checking');
  await expect(rows.first()).toContainText('$45.00');
  // a supporting payment opens to be read, its usual form behind Edit; closing it changes nothing
  await rows.first().getByRole('button').click();
  await toEdit(page, /city gym/i);
  await expect(page.getByRole('dialog').getByTestId('merchant')).toHaveValue(/city gym/i);
  await page.keyboard.press('Escape'); // back to its page, then out
  await expect(page.getByRole('dialog').getByTestId('tx-amount')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6b-1440-light-insights.png`, fullPage: true });

  // View in Transactions: the existing filter (payee text and the run's dates)
  await expect(gym.getByTestId('insight-transactions')).toBeVisible();
  await gym.getByTestId('insight-transactions').click();
  await expect(page).toHaveURL(/\/transactions\?q=CITY\+GYM|\/transactions\?q=City\+Gym/i);
  await expect(page.locator('#tx-search')).toHaveValue(/city gym/i);
  await expect(page.locator('main')).toContainText(/City Gym/i);
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
});

test('dismiss for this session only: hidden, counted, restorable; figures and records unchanged', async ({ page }) => {
  await sample(page);
  await importPatterns(page);
  const sts = await page.getByTestId('safe-to-spend').innerText();
  const month = (await page.getByTestId('month-end').textContent())!; // folded under Balance details: innerText would be empty
  expect(month).toMatch(/^\$[\d,]+\.\d\d$/);
  await go(page, '/insights');
  await expect(page.getByTestId('insights-dismiss-note')).toHaveText('Dismissing only hides this insight until Clarity is closed or locked. It doesn’t delete any transaction or change any figure.');
  await more(insight(page, /City Gym/i));
  await page.getByRole('button', { name: /^Dismiss insight: City Gym$/i }).click();
  await expect(page.getByText(/City Gym dismissed for this session\. Nothing was deleted or changed\./i)).toBeVisible();
  await expect(insight(page, /City Gym/i)).toHaveCount(0);
  await expect(page.getByTestId('insights-restore')).toHaveText('Show 1 dismissed');
  // Home: the count follows; the figures don't move; the transactions are still there
  await go(page, '/');
  await expect(page.getByTestId('home-insights').locator('.grow')).toHaveText('1 repeated payment found in your records');
  await expect(page.getByTestId('safe-to-spend')).toHaveText(sts);
  await expect(page.getByTestId('month-end')).toHaveText(month);
  await go(page, '/transactions?q=gym&from=2026-08-01&to=2026-11-30');
  await expect(page.locator('main')).toContainText(/City Gym/i);
  // all dismissed → its own state; restore brings both back
  await go(page, '/insights');
  await more(insight(page, /Lunch Club/i));
  await page.getByRole('button', { name: /^Dismiss insight: Lunch Club$/i }).click();
  await expect(page.getByTestId('insights-all-dismissed')).toContainText('All insights dismissed');
  await page.getByTestId('insights-restore').click();
  await expect(page.getByTestId('insight')).toHaveCount(2);
});

for (const [w, scheme] of [[390, 'light'], [834, 'dark'], [1440, 'dark'], [320, 'light']] as const) {
  test(`${w}px ${scheme}: Insights fits without sideways scrolling; facts and actions stay inside the card`, async ({ page }) => {
    await sample(page, w, scheme);
    await importPatterns(page);
    if (w <= 900) { // Phase 10G: More is in the phone top bar (the sidebar is hidden up to 900px)
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Insights' }).click();
    } else {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Insights' }).click();
    }
    await expect(page.getByTestId('insight')).toHaveCount(2);
    for (const card of await page.getByTestId('insight').all()) await more(card);
    expect(await noSideScroll(page)).toBe(true);
    for (const card of await page.getByTestId('insight').all()) {
      const c = (await card.boundingBox())!;
      for (const id of ['insight-amount', 'insight-transactions', 'insight-dismiss']) {
        const b = (await card.getByTestId(id).boundingBox())!;
        expect(b.x >= c.x - 0.5 && b.x + b.width <= c.x + c.width + 0.5).toBe(true);
      }
    }
    // no figure spills out of its own cell into the next one (e.g. a long range of amounts)
    const spills = await page.locator('.insight-facts dd').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(spills).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/6b-${w}-${scheme}-insights.png`, fullPage: true });
  });
}
