import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard, toEdit } from './helpers';
import { scan, type Finding } from './spanish';

/**
 * Phase 22 "To review": an import leaves its suggested categories waiting; the user confirms or changes them.
 * The statement by hand (today Sep 3, 2026): Trader Joe's 64.12 (rule: Groceries), Best Buy 20.00 (rule: Shopping),
 * Zzyx Holdings 15.00 (no match: no category).
 */
const CSV = "Date,Description,Amount\n09/03/2026,TRADER JOE'S #552,-64.12\n09/02/2026,BEST BUY 118,-20.00\n09/02/2026,ZZYX HOLDINGS,-15.00\n";
const SHOTS = process.env['REVIEW_SHOTS'];
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);

async function imported(page: Page) {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await expect(page.getByTestId('home-to-review')).toHaveCount(0);
  await go(page, '/import');
  await page.getByTestId('import-file').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await page.getByTestId('date-format').selectOption('MM/DD/YYYY'); // these dates could be read two ways
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toHaveText('3 new transactions imported');
}
const rows = (page: Page) => page.getByTestId('review-row');
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('import → review: confirm, change, undo, confirm the rest; the entry points come and go', async ({ page }) => {
  await imported(page);
  await page.getByTestId('import-review-categories').click();
  await expect(page.getByRole('heading', { level: 1, name: 'To review' })).toBeVisible();
  await expect(page.getByTestId('review-needs').getByTestId('review-row')).toHaveCount(1);
  await expect(page.getByTestId('review-check').getByTestId('review-row')).toHaveCount(2);
  const joe = rows(page).filter({ hasText: 'TRADER JOE' });
  await expect(joe).toContainText('Suggested by Clarity');
  await expect(joe).toContainText('−$64.12');

  // changing the drop-down only prepares the choice
  await joe.getByRole('combobox').selectOption({ label: 'Dining out' });
  await expect(joe).toContainText('Your choice');
  await expect(rows(page)).toHaveCount(3);
  await joe.getByRole('button', { name: /^Confirm/ }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-confirm'))).toBe(true); // the keyboard stays in the list
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(3);

  // back in the list with its prepared choice; "Confirm all 2" never touches the row with no category
  await expect(page.getByTestId('review-confirm-all')).toHaveText('Confirm all 2');
  await page.getByTestId('review-confirm-all').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('No suggestion');
  await go(page, '/transactions');
  await expect(page.getByTestId('tx-to-review')).toContainText('1 imported transaction to review');
  await go(page, '/');
  await page.getByTestId('home-to-review').getByRole('button').click();
  await rows(page).getByRole('button', { name: /^Leave uncategorized/ }).click();
  await expect(page.getByTestId('review-empty')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');
  await go(page, '/transactions');
  await expect(page.getByTestId('tx-to-review')).toHaveCount(0);
  await expect(page.locator('table.data')).toContainText('Dining out');
});

test('still waiting after a reload and unlock; saving the edit form settles a row', async ({ page }) => {
  await imported(page);
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill('river otter lantern');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // unlocked, on the page it was locked on (Import)
  await go(page, '/');
  await expect(page.getByTestId('home-to-review')).toContainText('3 imported transactions to review');
  await page.getByTestId('home-to-review').getByRole('button').click();
  await rows(page).filter({ hasText: 'BEST BUY' }).locator('.rv-name').click();
  await toEdit(page);
  await page.getByTestId('save-tx').click();
  await expect(rows(page)).toHaveCount(2);
});

for (const [width, scheme] of [[1280, 'light'], [390, 'light'], [320, 'dark']] as const) {
  test(`fits and reads in both languages at ${width} px (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await imported(page);
    await page.setViewportSize({ width, height: 900 });
    const shot = async (name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true }); };
    for (const path of ['/import', '/', '/transactions', '/transactions/review']) {
      if (path !== '/import') await go(page, path);
      expect(await noOverflow(page), path).toBeLessThanOrEqual(0);
      await shot(`en${path.replace(/\//g, '_')}`);
    }
    const small = await page.evaluate(() => [...document.querySelectorAll('.to-review *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && !e.closest('.sr-only') && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent));
    expect(small).toEqual([]);
    for (const n of await page.locator('.rv-name').all()) expect((await n.boundingBox())!.height, await n.innerText()).toBeLessThan(44); // names keep room: one line here
    if (width <= 900) for (const b of await page.locator('[data-confirm], .rv-pick select, [data-testid="review-confirm-all"]').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await go(page, '/settings#preferences');
    await page.getByRole('button', { name: 'Español' }).click();
    const found: Finding[] = [];
    for (const path of ['/', '/transactions', '/transactions/review']) {
      await go(page, path);
      await page.waitForTimeout(200);
      if (path.endsWith('review')) { await expect(page.getByRole('heading', { level: 1, name: 'Por revisar' })).toBeVisible(); expect(await noOverflow(page)).toBeLessThanOrEqual(0); await shot('es_review'); }
      await scan(page, path, found);
    }
    // the payees are the bank's own words, and "Rent" / "Checking" were typed in English during setup
    const words = found.filter((f) => !/TRADER|BEST BUY|ZZYX|Trader|Best Buy|Zzyx|Rent|Checking|Paycheck/.test(f.text));
    expect(words, JSON.stringify(words)).toEqual([]);
  });
}
