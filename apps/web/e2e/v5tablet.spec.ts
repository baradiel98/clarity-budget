import { expect, test, type Page } from '@playwright/test';

/**
 * Visual V5 (production build, sample data, today Fri, Nov 13, 2026).
 * 1. The combined "All spendable cash" view says, on today's row and in today's Day details, that the starting balance
 *    already includes recorded transactions, and links to Transactions; one account's view keeps its own per-transaction
 *    history and gets neither. Sample: $2,871.23 recorded today (Everyday Checking $1,000.00 opening + 11 transactions).
 * 2. Tablet layouts (768 to 1080 px) use the width; phone and desktop layouts are unchanged.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, height = 1000) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const noSideways = async (page: Page, w: number) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);

test.describe('recorded-balance clarity', () => {
  test('combined view: today\'s row and Day details say recorded transactions are included and lead to Transactions', async ({ page }) => {
    await sample(page);
    await go(page, '/planning');
    await expect(page.getByTestId('tl-recorded-note')).toHaveCount(1);
    const note = page.getByTestId('tl-day').first().getByTestId('tl-recorded-note');
    await expect(note).toContainText("Start already includes every transaction you've recorded through today.");
    await expect(page.getByTestId('tl-day').first().getByTestId('tl-day-start')).toContainText('$2,871.23');
    await page.getByRole('button', { name: 'Day details: Fri, Nov 13, All spendable cash' }).click();
    const d = page.getByRole('dialog');
    const rec = d.locator('.explain-line').filter({ hasText: 'Current recorded balance' });
    await expect(rec).toContainText('$2,871.23');
    await expect(rec).toContainText("Includes every transaction you've recorded through today on your spendable accounts. To see them one by one, open Transactions.");
    await expect(d.locator('.explain-line').filter({ hasText: 'End of day' })).toContainText('$2,871.23');
    await d.getByTestId('explain-link').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/transactions$/);
    await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
    // the row's own link goes there too
    await go(page, '/planning');
    await note.getByTestId('tl-recorded-link').click();
    await expect(page).toHaveURL(/\/transactions$/);
    // a later day: no note, no link
    await go(page, '/planning');
    await page.getByRole('button', { name: 'Day details: Wed, Nov 18, All spendable cash' }).click();
    await expect(page.getByRole('dialog').getByTestId('explain-link')).toHaveCount(0);
  });

  test('one account: no combined note; today\'s Day details still lists each recorded transaction', async ({ page }) => {
    await sample(page);
    await go(page, '/planning');
    await page.getByTestId('ledger-scope').selectOption({ label: 'Everyday Checking' });
    await expect(page.getByTestId('tl-recorded-note')).toHaveCount(0);
    await page.getByRole('button', { name: 'Day details: Fri, Nov 13, Everyday Checking' }).click();
    const d = page.getByRole('dialog');
    await expect(d.getByTestId('explain-link')).toHaveCount(0);
    await expect(d.locator('.explain-line').filter({ hasText: 'Recorded' }).first()).toBeVisible();
    expect(await d.locator('.explain-line').filter({ hasText: 'Recorded' }).count()).toBeGreaterThanOrEqual(11);
    await expect(d.locator('.explain-line').filter({ hasText: 'Recorded balance today' })).toContainText('$2,871.23');
  });
});

test.describe('tablet layouts', () => {
  for (const w of [768, 834, 1024]) {
    test(`${w}px: every screen fits; Home has no gap; Planning cards in two columns; Budget names whole`, async ({ page }) => {
      await sample(page, w);
      for (const path of ['/', '/planning', '/transactions', '/budget', '/reports', '/settings', '/what-if']) { await go(page, path); await page.waitForTimeout(200); await noSideways(page, w); }
      await go(page, '/');
      // Phase 11B (Budget First): one column below 1100 px, each group at the 24 px gap: Safe to Spend, Your bank should show today (19c), Budgets, Bills and income, Accounts, Recent
      await page.waitForTimeout(200);
      const parts = await page.evaluate(() => ['[data-testid="sts-group"]', '[data-testid="bank-today"]', '[data-testid="home-budget"]', '.upcoming-card', '.h11-accounts', '[aria-labelledby="h-recent"]'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { x: r.x, y: r.y, height: r.height }; })); // one measurement
      for (let i = 1; i < parts.length; i++) { expect(Math.round(parts[i]!.y - (parts[i - 1]!.y + parts[i - 1]!.height))).toBe(24); expect(Math.abs(parts[i]!.x - parts[0]!.x)).toBeLessThan(1); }
      await go(page, '/planning');
      const income = await box(page, 'section[aria-labelledby="g-income"]');
      const bills = await box(page, 'section[aria-labelledby="g-bills"]');
      expect(Math.abs(income.x - bills.x)).toBeGreaterThan(100); // side by side columns
      await go(page, '/budget');
      const cut = await page.locator('.budget-row .name button').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
      expect(cut).toEqual([]);
    });
  }

  test('1024px: Settings sections above the content (not three columns); What-if "Why" links on one line; Add Transaction fits', async ({ page }) => {
    await sample(page, 1024, 900);
    await go(page, '/settings');
    const nav = await box(page, '.settings-nav');
    const first = await box(page, '.settings-grid > :not(.settings-nav)');
    expect(first.y).toBeGreaterThan(nav.y + nav.height - 1);
    expect(first.width).toBeGreaterThan(650);
    await go(page, '/what-if');
    await page.getByTestId('whatif-add').click(); await page.getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill('100'); await page.getByTestId('whatif-save').click();
    const now = page.getByTestId('whatif-why-now-sts'), withC = page.getByTestId('whatif-why-sts');
    expect(Math.abs((await now.boundingBox())!.y - (await withC.boundingBox())!.y)).toBeLessThan(2);
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('whatif-close').click();
    await page.getByRole('button', { name: 'Add Transaction' }).first().click();
    const dlg = (await page.getByRole('dialog').boundingBox())!;
    expect(dlg.x).toBeGreaterThanOrEqual(0);
    expect(dlg.x + dlg.width).toBeLessThanOrEqual(1024);
    expect(dlg.y + dlg.height).toBeLessThanOrEqual(900);
  });

  for (const w of [1100, 1280, 1440]) {
    test(`${w}px desktop Home (Phase 11B): Bills and income lines up with Safe to Spend; Accounts follows at the normal gap; Your bank should show today follows Safe to Spend, then Budgets`, async ({ page }) => {
      await sample(page, w);
      await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished))); // figures settle (fit-to-width) before measuring
      const [sts, bal, up, bank, next] = [await box(page, '[data-testid="sts-group"]'), await box(page, '.h11-accounts'), await box(page, '.upcoming-card'), await box(page, '[data-testid="bank-today"]'), await box(page, '[data-testid="home-budget"]')];
      expect(Math.round(bal.y - (up.y + up.height))).toBe(24); // Accounts follows Bills and income at the gap
      expect(Math.abs(up.y - sts.y)).toBeLessThan(1);
      expect(Math.round(bank.y - (sts.y + sts.height))).toBe(24); // Phase 19c: Your bank should show today follows Safe to Spend at the gap
      expect(Math.round(next.y - (bank.y + bank.height))).toBe(24); // then Budgets
      expect(up.x).toBeGreaterThan(sts.x + sts.width - 1); // beside Safe to Spend
      await noSideways(page, w);
    });
  }

  test('desktop and phone are unchanged: Settings list beside the content at 1440; Planning side column at 1440; one column at 390', async ({ page }) => {
    await sample(page, 1440);
    await go(page, '/settings');
    const nav = await box(page, '.settings-nav');
    const first = await box(page, '.settings-grid > :not(.settings-nav)');
    expect(first.x).toBeGreaterThan(nav.x + nav.width - 1);
    await go(page, '/planning');
    const tl = await box(page, 'section[aria-labelledby="tl"]');
    const income = await box(page, 'section[aria-labelledby="g-income"]');
    expect(income.x).toBeGreaterThan(tl.x + tl.width - 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await go(page, '/');
    const [sts, bal] = [await box(page, '[data-testid="sts-group"]'), await box(page, '.h11-accounts')];
    expect(bal.y).toBeGreaterThan(sts.y + sts.height - 1);
    await go(page, '/planning');
    const [i2, b2] = [await box(page, 'section[aria-labelledby="g-income"]'), await box(page, 'section[aria-labelledby="g-bills"]')];
    expect(Math.abs(i2.x - b2.x)).toBeLessThan(2);
  });
});
