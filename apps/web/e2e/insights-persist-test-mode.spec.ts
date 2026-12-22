import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Phase 6F through the real web app with a saved workspace (the test-mode build: a real encrypted IndexedDB vault filled
 * with sample data, port 4174). Sample data on Fri, Nov 13, 2026 plus an imported statement: City Gym $45.00 on Aug–Nov 3
 * (Likely) and Lunch Club three times (Possible). Dismissing and "Mark as reviewed" are saved in the workspace: they
 * survive reload and lock → unlock; a change decided in an out-of-date tab is refused and nothing is overwritten.
 */
const SHOTS = process.env.SHOTS_DIR;
const PASSPHRASE = 'clarity sample data';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const CSV = [
  '2026-08-03,CITY GYM,-45.00,', '2026-09-03,CITY GYM,-45.00,', '2026-10-03,CITY GYM,-45.00,', '2026-11-03,CITY GYM,-45.00,',
  '2026-10-23,LUNCH CLUB,-12.00,', '2026-10-30,LUNCH CLUB,-15.50,', '2026-11-06,LUNCH CLUB,-13.00,',
].join('\n') + '\n';
async function open(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.goto('/');
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
async function importPatterns(page: Page) {
  await go(page, '/import');
  await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
  await page.getByTestId('import-file').setInputFiles({ name: 'gym.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n' + CSV) });
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
}
const insight = (page: Page, payee: RegExp) => page.getByTestId('insight').filter({ has: page.getByRole('heading', { name: payee }) });

/** Phase 28: Dismiss and Mark as reviewed are under a finding's More (opened if it is closed). */
const openMore = async (card: Locator) => { if (!(await card.locator('.insight-more').evaluate((d) => (d as HTMLDetailsElement).open))) await card.locator('.insight-more > summary').click(); };

test('dismiss and mark as reviewed are saved: they survive reload and lock → unlock; Home counts only unreviewed findings', async ({ page }) => {
  await open(page);
  await importPatterns(page);
  await go(page, '/');
  await expect(page.getByTestId('home-insights').locator('.grow')).toHaveText('2 repeated payments found in your records'); // Phase 11B: a link row
  await go(page, '/insights');
  await expect(page.getByTestId('insights-dismiss-note')).toHaveText('Dismissing hides a finding until its evidence changes; marking it as reviewed keeps it listed. Neither deletes a transaction or changes any figure.');
  await openMore(insight(page, /City Gym/i));
  await insight(page, /City Gym/i).getByTestId('insight-dismiss').click();
  await expect(page.getByText(/dismissed until its evidence changes\. Nothing was deleted or changed\./)).toBeVisible();
  await openMore(insight(page, /Lunch Club/i));
  await insight(page, /Lunch Club/i).getByTestId('insight-acknowledge').click();
  await expect(insight(page, /City Gym/i)).toHaveCount(0);
  await expect(insight(page, /Lunch Club/i).getByTestId('insight-reviewed')).toHaveText('Reviewed');
  await expect(insight(page, /Lunch Club/i).getByTestId('insight-acknowledge')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6f-1440-insights.png`, fullPage: true });
  // Home counts listed, unreviewed findings only: none left
  await go(page, '/');
  await expect(page.getByTestId('home-insights')).toHaveCount(0);
  // reload: the same encrypted workspace is opened again
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/insights');
  await expect(insight(page, /City Gym/i)).toHaveCount(0);
  await expect(insight(page, /Lunch Club/i).getByTestId('insight-reviewed')).toBeVisible();
  // lock → unlock with the passphrase
  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/insights');
  await expect(insight(page, /City Gym/i)).toHaveCount(0);
  await expect(insight(page, /Lunch Club/i).getByTestId('insight-reviewed')).toBeVisible();
  // Show dismissed removes the saved dismissal; Undo puts it back
  await page.getByTestId('insights-restore').click();
  await expect(insight(page, /City Gym/i)).toHaveCount(1);
  await openMore(insight(page, /City Gym/i));
  await insight(page, /City Gym/i).getByTestId('insight-dismiss').click();
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(insight(page, /City Gym/i)).toHaveCount(1);
});

test('two tabs: a dismissal decided in an out-of-date tab is refused, that tab shows the latest data, nothing is overwritten', async ({ context }) => {
  const a = await context.newPage();
  await open(a);
  await importPatterns(a);
  const b = await context.newPage();
  // Phase 11B refreshes this tab by a message or its own 15 s check; without either, only the storage check protects the data
  await b.addInitScript(() => { delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel; const every = window.setInterval.bind(window); window.setInterval = ((f: () => void, ms?: number) => (ms === 15_000 ? 0 : every(f, ms))) as typeof window.setInterval; });
  await open(b);
  await go(a, '/insights');
  await go(b, '/insights');
  await expect(insight(b, /City Gym/i)).toHaveCount(1);
  await openMore(insight(a, /City Gym/i));
  await insight(a, /City Gym/i).getByTestId('insight-dismiss').click();
  await expect(insight(a, /City Gym/i)).toHaveCount(0);
  // tab B still shows City Gym (its data is out of date); its change is refused and B reloads the latest data
  await openMore(insight(b, /Lunch Club/i));
  await insight(b, /Lunch Club/i).getByTestId('insight-acknowledge').click();
  await expect(insight(b, /City Gym/i)).toHaveCount(0);
  await expect(insight(b, /Lunch Club/i).getByTestId('insight-reviewed')).toHaveCount(0);
  // trying again on the latest data works; A's dismissal is still there
  await openMore(insight(b, /Lunch Club/i));
  await insight(b, /Lunch Club/i).getByTestId('insight-acknowledge').click();
  await expect(insight(b, /Lunch Club/i).getByTestId('insight-reviewed')).toBeVisible();
  await a.reload();
  await expect(a.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(a, '/insights');
  await expect(insight(a, /City Gym/i)).toHaveCount(0);
  await expect(insight(a, /Lunch Club/i).getByTestId('insight-reviewed')).toBeVisible();
});
