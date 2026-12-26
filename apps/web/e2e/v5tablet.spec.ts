import { expect, test, type Page } from './test';
import { SETTINGS, startOver } from './helpers';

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
  await startOver(page);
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
      for (const path of ['/', '/planning', '/transactions', '/budget', '/reports', ...SETTINGS, '/what-if']) { await go(page, path); await page.waitForTimeout(200); await noSideways(page, w); }
      await go(page, '/');
      // Phase 23: one column below 1100 px, each section at the 30 px gap: Safe to Spend, Next up, Budgets, Your bank should show
      await page.waitForTimeout(200);
      const parts = await page.evaluate(() => ['[data-testid="sts-group"]', '.upcoming-card', '[data-testid="home-budget"]', '[data-testid="bank-today"]'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { x: r.x, y: r.y, height: r.height }; })); // one measurement
      for (let i = 1; i < parts.length; i++) { expect(Math.round(parts[i]!.y - (parts[i - 1]!.y + parts[i - 1]!.height))).toBe(i === 1 && w <= 900 ? 28 : 30); expect(Math.abs(parts[i]!.x - parts[0]!.x)).toBeLessThan(1); }
      await go(page, '/planning');
      const income = await box(page, 'section[aria-labelledby="g-income"]');
      const bills = await box(page, 'section[aria-labelledby="g-bills"]');
      expect(Math.abs(income.x - bills.x)).toBeGreaterThan(100); // side by side columns
      await go(page, '/budget');
      const cut = await page.locator('.budget-row .name button').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
      expect(cut).toEqual([]);
    });
  }

  test('1024px: Settings shows its list, then one section (not three columns); What-if "Why" links on one line; Add Transaction fits', async ({ page }) => {
    await sample(page, 1024, 900);
    await go(page, '/settings');
    const nav = await box(page, '.settings-nav');
    expect(nav.width).toBeGreaterThan(650); // Phase 37: the list has the width to itself, then the section does
    await expect(page.locator('.set-detail')).toBeHidden();
    await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Preferences' }).click();
    await expect(page.locator('.settings-nav')).toBeHidden();
    expect((await box(page, '.set-detail')).width).toBeGreaterThan(650);
    await go(page, '/what-if');
    await page.getByTestId('whatif-add').click(); await page.getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill('100'); await page.getByTestId('whatif-save').click();
    const now = page.getByTestId('whatif-why-now-sts'), withC = page.getByTestId('whatif-why-sts');
    await expect(now).toBeVisible(); await expect(withC).toBeVisible();
    // Phase 64: both places at the same moment; read one after the other, the card had moved in between while it was still coming in
    expect(await page.evaluate(() => { const y = (t: string) => document.querySelector(`[data-testid="${t}"]`)!.getBoundingClientRect().y; return Math.abs(y('whatif-why-now-sts') - y('whatif-why-sts')); })).toBeLessThan(2);
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('whatif-close').click();
    await page.getByRole('button', { name: 'Add Transaction' }).first().click();
    const dlg = (await page.getByRole('dialog').boundingBox())!;
    expect(dlg.x).toBeGreaterThanOrEqual(0);
    expect(dlg.x + dlg.width).toBeLessThanOrEqual(1024);
    expect(dlg.y + dlg.height).toBeLessThanOrEqual(900);
  });

  for (const w of [1100, 1280, 1440]) {
    test(`${w}px desktop Home (Phase 23): Next up, Budgets and Your bank should show start on one line, 30 px under Safe to Spend`, async ({ page }) => {
      await sample(page, w);
      await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished))); // figures settle (fit-to-width) before measuring
      const [sts, up, bud, bank] = [await box(page, '[data-testid="sts-group"]'), await box(page, '.upcoming-card'), await box(page, '[data-testid="home-budget"]'), await box(page, '[data-testid="bank-today"]')];
      for (const c of [up, bud, bank]) expect(Math.round(c.y - (sts.y + sts.height))).toBe(30);
      expect(bud.x).toBeGreaterThan(up.x + up.width - 1);
      expect(bank.x).toBeGreaterThan(bud.x + bud.width - 1);
      await noSideways(page, w);
    });
  }

  test('desktop and phone are unchanged: Settings list beside the content at 1440; Planning side column at 1440; one column at 390', async ({ page }) => {
    await sample(page, 1440);
    await go(page, '/settings');
    const nav = await box(page, '.settings-nav');
    const first = await box(page, '.set-detail');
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
