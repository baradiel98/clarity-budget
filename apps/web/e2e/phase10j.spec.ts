import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10J in Chromium (production build, sample data, Fri, Nov 13, 2026): colour and charts. Hand-checked values
 * (the same as packages/data/test/phase10j-charts.test.ts):
 *   Last 7 days (Nov 7–13): 52.33, 38.60, 15.49, 48.20, 5.75, 64.12, 0.00 = $224.49; the tallest is Thu, Nov 12.
 *   November purchases (Phase 10K: coffee is Dining out, fuel is Transport): Rent 1,450.00 (84%), Groceries 116.45 (7%),
 *   Dining out 50.10 (3%), Transport 48.20 (3%), Shopping 24.50 (1%), Health 18.99 (1%), Subscriptions 15.49 (1%) = $1,723.73.
 *   Groceries budget: 116.45 of 450.00 = 25.9% → 26%; the ring's arc is 26% of 2π·21 = 34.31.
 *   Category colours (light): Groceries --cat-1 #2F6BF0, Dining out --cat-2 #D9307A; income green #127842.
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
const BLUE = 'rgb(47, 107, 240)';
const PINK = 'rgb(217, 48, 122)';
const circle = (page: Page, row: ReturnType<Page['locator']>) => row.locator('.cat-icon').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color, getComputedStyle(e).borderRadius]);

test('This week (Phase 11B: first on Reports, moved from Home): spending over the last 7 days, a bar per day in the category colour, described day by day', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('week-spending')).toHaveCount(0);
  await page.evaluate(() => { history.pushState({}, '', '/reports'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
  const w = page.getByTestId('report-week').getByTestId('week-spending');
  await expect(w.getByTestId('week-total')).toHaveText('$224.49');
  const pic = w.getByRole('img');
  await expect(pic).toHaveAccessibleName('Purchases by day. Sat, Nov 7: $52.33; Sun, Nov 8: $38.60; Mon, Nov 9: $15.49; Tue, Nov 10: $48.20; Wed, Nov 11: $5.75; Thu, Nov 12: $64.12; Fri, Nov 13: $0.00.');
  await expect(w).toContainText('Most on Thu, Nov 12: $64.12, mostly Groceries. Recorded spending only.');
  const cols = w.locator('.wk-col');
  await expect(cols).toHaveCount(7);
  const h = await cols.evaluateAll((cs) => cs.map((c) => { const i = c.querySelector('i')!; return [Math.round((i.getBoundingClientRect().height * 1000) / c.getBoundingClientRect().height) / 10, getComputedStyle(i).backgroundColor]; }));
  expect(h[5]).toEqual([100, BLUE]); // Nov 12, the tallest: Groceries
  expect(h[0]![0]).toBeCloseTo(81.6, 0); // 52.33 / 64.12
  expect(h[0]![1]).toBe(BLUE);
  expect(h[1]![1]).toBe(PINK); // Nov 8: Dining out
  await expect(cols.nth(6)).toHaveClass(/today/);
});

test('category circles: the category colour with a white icon in Transactions and Recent; income is green', async ({ page }) => {
  await sample(page);
  const recent = page.getByTestId('recent');
  expect(await circle(page, recent.getByRole('button', { name: 'Edit Whole Foods' }))).toEqual([BLUE, 'rgb(255, 255, 255)', '50%']);
  await go(page, '/transactions');
  const list = page.locator('main');
  expect(await circle(page, list.locator('.tx-item', { hasText: 'Corner Bistro' }))).toEqual([PINK, 'rgb(255, 255, 255)', '50%']);
  expect(await circle(page, list.locator('.tx-item', { hasText: 'Paycheck' }).first())).toEqual(['rgb(21, 127, 63)', 'rgb(255, 255, 255)', '50%']);
  const box = (await list.locator('.tx-item', { hasText: 'Whole Foods' }).locator('.cat-icon').boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([40, 40]);
});

test('Budget, Where it went: the month’s spending in the centre, the five largest listed, the rest one tap away', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const ring = page.getByTestId('spending-ring');
  await expect(ring.getByTestId('ring-total')).toHaveText('$1,723.73');
  expect(await ring.getByTestId('ring-total').evaluate((e) => parseFloat(getComputedStyle(e.querySelector('.money') ?? e).fontSize))).toBe(22);
  await expect(ring).toContainText('spent in November');
  const rows = ring.locator('.ring-list').first().locator('.ring-row');
  await expect(rows).toHaveText([/Rent & mortgage84% of purchases\$1,450\.00/, /Groceries7% of purchases\$116\.45/, /Dining out3% of purchases\$50\.10/, /Transport3% of purchases\$48\.20/, /Shopping1% of purchases\$24\.50/]);
  const more = ring.locator('details.ring-more');
  await expect(more.locator('summary')).toHaveText('2 more categories');
  await more.locator('summary').click();
  await expect(more.locator('.ring-row')).toHaveText([/Health1% of purchases\$18\.99/, /Subscriptions1% of purchases\$15\.49/]);
  await expect(ring).toContainText('Recorded spending only, budgeted or not. Shares are of purchases.');
  await expect(ring.locator('.ring-wrap > svg')).toHaveAttribute('aria-hidden', 'true'); // the list says it in words
  // owner: budgets first; the ring comes after the Budgets and Not budgeted lists
  expect((await ring.boundingBox())!.y).toBeGreaterThan((await page.getByRole('heading', { name: 'Budgets' }).boundingBox())!.y);
  expect((await ring.boundingBox())!.y).toBeGreaterThan((await page.getByRole('heading', { name: 'Not budgeted' }).boundingBox())!.y);
});

test('Budget rows on phones: a progress ring around the category circle (26% for Groceries, a dot for today); the bar keeps the words', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const row = page.getByTestId('budget-cat_groceries');
  const arc = row.locator('.bring-arc');
  await expect(arc).toBeVisible();
  expect(Number((await arc.locator('.bring-fill').getAttribute('stroke-dasharray'))!.split(' ')[0])).toBeCloseTo(34.31, 1);
  await expect(arc.locator('.bring-today')).toHaveCount(1);
  await expect(row.getByRole('img', { name: '26% of budget spent' })).toHaveCount(1); // the bar, kept for assistive technology
  await expect(row).toContainText('$333.55 left');
  await expect(row.getByRole('textbox', { name: 'Monthly budget for Groceries' })).toHaveValue('450.00');
  // wide screens: the bar column, no ring
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(arc).toBeHidden();
  await expect(row.getByRole('img', { name: '26% of budget spent' })).toBeVisible();
});

test('no two categories share a colour: all 12 default categories on Budget, in both themes', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 1440, scheme);
    await go(page, '/budget');
    await page.getByTestId('budget-idle').locator('summary').click();
    const rows = await page.locator('.budget-row[data-testid^="budget-cat_"]').evaluateAll((rs) => rs.map((r) => [r.getAttribute('data-testid'), getComputedStyle(r.querySelector('.cat-icon')!).backgroundColor]));
    expect(rows.length, scheme).toBe(12); // Phase 10K: the 12 default spending categories
    expect(new Set(rows.map(([, c]) => c)).size, scheme).toBe(12);
    expect(rows.every(([, c]) => c !== 'rgba(0, 0, 0, 0)')).toBe(true);
  }
});

test('no sideways scroll on Home, Transactions and Budget at 320–1440 px in both themes', async ({ page }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    for (const w of [320, 375, 390, 768, 1024, 1440]) {
      await sample(page, w, scheme);
      for (const path of ['/', '/transactions', '/budget']) {
        await go(page, path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${scheme} ${w} ${path}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

test('fix: Health is rose, not green, so only income is green; Rent is fuchsia (no grey ring)', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const list = page.locator('main');
  expect(await circle(page, list.locator('.tx-item', { hasText: 'Pharmacy' }))).toEqual(['rgb(225, 29, 72)', 'rgb(255, 255, 255)', '50%']); // #E11D48
  expect(await circle(page, list.locator('.tx-item', { hasText: 'Paycheck' }).first())).toEqual(['rgb(21, 127, 63)', 'rgb(255, 255, 255)', '50%']); // income #157F3F (Phase 11A)
  await go(page, '/budget');
  expect(await page.getByTestId('ring-cat_housing').locator('.cat-icon').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(192, 38, 211)'); // #C026D3
});

test('fix: on phones the low point’s date sits on its own line under the label; wide screens keep one line', async ({ page }) => {
  await sample(page);
  const low = page.getByTestId('sts-low');
  await expect(low).toHaveText('Lowest through Dec 31 · Dec 1$2,621.42'); // the words are unchanged
  const [label, date] = [(await low.locator('> span').first().boundingBox())!, (await low.locator('.sub').boundingBox())!];
  expect(date.y).toBeGreaterThan(label.y + 10); // its own line
  expect(Math.round(date.x)).toBe(Math.round(label.x)); // under the label, not broken off mid-line
  await expect(low.locator('.sep')).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(low.locator('.sep')).toBeVisible();
  // same line, once the resize has settled (polled: the boxes are read right after the viewport changes)
  await expect.poll(async () => { const [l2, d2] = [(await low.locator('> span').first().boundingBox())!, (await low.locator('.sub').boundingBox())!]; return Math.abs(d2.y + d2.height / 2 - (l2.y + l2.height / 2)); }).toBeLessThan(6);
});
