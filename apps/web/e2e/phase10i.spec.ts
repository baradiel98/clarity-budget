import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast, useLiquid } from './helpers';

/**
 * Phase 10I in Chromium (production build, sample data, Fri, Nov 13, 2026): the owner-approved "runway" direction and
 * the glass tab bar. Hand-checked values (packages/data/src/demo.ts):
 *   Safe to Spend's period runs to Dec 31 (48 days from Nov 13).
 *   Paydays (every 2 weeks, Checking): Nov 19, Dec 3, Dec 17, Dec 31 = 4.
 *   Cash bills and transfers from Checking: Electricity Nov 18 and Dec 18, Phone Nov 22 and Dec 22, Card payment Nov 25
 *   and Dec 25, Savings Nov 30 and Dec 31, Rent Dec 1 = 9. (Streaming is charged to the card, so it is not cash.)
 *   Lowest point $2,621.42 on Dec 1 (the figure on the low-point line); Dec 1 is 18 of 48 days along = 37.5%.
 *   Transactions, November: income $1,860.00, spending $1,723.73, net +$136.27.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main (compact)' });

test('the runway (Phase 11B: on Planning, Cash over time): described in words, paydays above, bills below, the low point where Safe to Spend says it is', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('sts-low')).toContainText('$2,621.42'); // the same figure, in words, on Home
  await expect(page.getByTestId('runway')).toHaveCount(0); // moved off Home (owner-approved spec)
  await go(page, '/planning');
  const rw = page.getByTestId('cash-outlook').getByTestId('runway');
  await expect(rw.getByRole('img')).toHaveAccessibleName('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
  await expect(rw.locator('.rw-in')).toHaveCount(4);
  await expect(rw.locator('.rw-out')).toHaveCount(9);
  expect(await page.getByTestId('runway-low').evaluate((e) => (e as HTMLElement).style.left)).toBe('37.5%');
  await expect(page.getByTestId('runway-low')).not.toHaveClass(/short/); // the low point stays above zero
  // marks sit inside the line's width
  const pic = (await rw.locator('.rw-pic').boundingBox())!;
  for (const t of await rw.locator('.rw-tick').all()) {
    const b = (await t.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(pic.x - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(pic.x + pic.width + 1);
  }
});

test('Home on phones (Phase 11B, Budget First): Safe to Spend, Budgets, Bills and income, Accounts, Recent; Safe to Spend is the blue hero (Phase 17)', async ({ page }) => {
  await sample(page);
  const ys = [];
  for (const sel of ['[data-testid="sts-group"]', '[data-testid="home-budget"]', '.upcoming-card', '.h11-accounts', '[aria-labelledby="h-recent"]']) ys.push((await page.locator(sel).boundingBox())!.y);
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  expect(await page.locator('[data-testid="sts-group"]').evaluate((e) => [getComputedStyle(e).backgroundImage, getComputedStyle(e).borderRadius, getComputedStyle(e).color])).toEqual(['linear-gradient(155deg, rgb(36, 87, 214), rgb(26, 68, 181))', '14px', 'rgb(255, 255, 255)']); // Phase 17: the blue hero, white text (6.2:1), 14 px corners (supersedes the Phase 16 white card)
  expect(await page.locator('[data-testid="sts-group"] .g11-pad').evaluate((e) => getComputedStyle(e).paddingLeft)).toBe('18px');
  // the date sits above the title; the title stays the page's heading
  const [date, h1] = [(await page.locator('.page-head .sub').boundingBox())!, (await page.locator('.page-head h1').boundingBox())!];
  expect(date.y).toBeLessThan(h1.y);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('November 2026');
});

test('Recent transactions: each row leads with its category circle (Phase 10J; was a dot in 10I)', async ({ page }) => {
  await sample(page);
  const recent = page.getByTestId('recent');
  await expect(recent.locator('.cdot')).toHaveCount(0);
  const rows = recent.locator('.list-row');
  expect(await rows.count()).toBeGreaterThan(0);
  // Phase 11B: each row stays inside its group (they used to run 16 px past the right edge)
  const g = (await recent.locator('xpath=ancestor::*[contains(@class,"g11")][1]').boundingBox())!;
  for (const r of await rows.all()) { const b = (await r.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(g.x - 0.5); expect(b.x + b.width).toBeLessThanOrEqual(g.x + g.width + 0.5); }
  for (const r of await rows.all()) {
    const icon = r.locator('.cat-icon');
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(await icon.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  }
});

test('Transactions: income and spending side by side, a split bar in proportion, the net under it', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const t = page.getByTestId('tx-totals');
  await expect(t).toContainText('Income$1,860.00');
  await expect(t).toContainText('Spending$1,723.73');
  await expect(t).toContainText('Net+$136.27');
  const grow = await t.locator('.split > span').evaluateAll((s) => s.map((e) => getComputedStyle(e).flexGrow));
  expect(grow).toEqual(['186000', '172373']);
  await expect(t.locator('.split')).toHaveAttribute('aria-hidden', 'true'); // the figures above say it in words
});

test('tab bar: drag the lens from Home to Budget and let go opens Budget; tapping still works', async ({ page }) => {
  await sample(page);
  const bar = nav(page).locator('.tabbar');
  const home = (await bar.getByRole('link', { name: 'Home' }).boundingBox())!;
  const budget = (await bar.getByRole('link', { name: 'Budget' }).boundingBox())!;
  const y = home.y + home.height / 2;
  await page.mouse.move(home.x + home.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(home.x + home.width / 2 + 20, y, { steps: 3 });
  await expect(bar).toHaveClass(/dragging/);
  await page.mouse.move(budget.x + budget.width / 2, y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Budget' })).toHaveAttribute('aria-current', 'page');
  await expect(bar).not.toHaveClass(/dragging/);
  // the lens settles on the current tab
  const lens = (await bar.locator('.tab-lens').boundingBox())!;
  const b2 = (await bar.getByRole('link', { name: 'Budget' }).boundingBox())!;
  await expect.poll(async () => Math.round((await bar.locator('.tab-lens').boundingBox())!.x)).toBe(Math.round(b2.x));
  expect(Math.round(lens.width)).toBe(Math.round(b2.width));
  await bar.getByRole('link', { name: 'Transactions' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
});

test('tab bar hides on scroll down and returns on scroll up or keyboard focus; Add stays visible throughout', async ({ page }) => {
  await sample(page);
  const n = nav(page);
  const add = n.getByRole('button', { name: 'Add Transaction' });
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 700);
  await expect(n).toHaveClass(/tabs-hidden/);
  await expect(add).toBeInViewport();
  await expect(add).toBeVisible();
  await page.mouse.wheel(0, -200);
  await expect(n).not.toHaveClass(/tabs-hidden/);
  await page.mouse.wheel(0, 700);
  await expect(n).toHaveClass(/tabs-hidden/);
  await n.getByRole('link', { name: 'Home' }).focus();
  await expect(n).not.toHaveClass(/tabs-hidden/);
  await expect(n.locator('.tabbar')).toBeInViewport();
});

test('glass tab bar: labels at least 4.5:1 over anything beneath it; Add is a blue glass circle', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 390, scheme);
    await useLiquid(page);
    expect(await tabLabelWorstContrast(page), scheme).toBeGreaterThanOrEqual(4.5);
    const add = nav(page).getByRole('button', { name: 'Add Transaction' });
    const r = (await add.boundingBox())!;
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([56, 56]); // Phase 16c: a glass-tinted circle above the dock
    expect(await add.evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
    // it floats above the docked bar, never over it
    const bar = (await nav(page).locator('.tabbar').boundingBox())!;
    expect(r.y + r.height).toBeLessThanOrEqual(bar.y);
  }
});

test('no sideways scroll on Home and Transactions at 320–1440 px in both themes', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const w of [320, 375, 390, 768, 1024, 1440]) {
      await sample(page, w, scheme);
      for (const path of ['/', '/transactions']) {
        await go(page, path);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${scheme} ${w} ${path}`).toBeLessThanOrEqual(0);
      }
    }
  }
});
