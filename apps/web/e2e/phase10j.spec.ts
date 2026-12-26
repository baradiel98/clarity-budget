import { expect, test, type Page } from '@playwright/test';
import { DAY, startOver } from './helpers';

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
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const BLUE = 'rgb(47, 107, 240)';
const PINK = 'rgb(217, 48, 122)';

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

test('category colour on phones (Phase 23): a dot before the category’s name, income green; the circles stay on Budget and wide screens', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const list = page.locator('main');
  const dot = (name: string) => list.locator('.tx-item', { hasText: name }).first().locator('.h12-pill').evaluate((e) => getComputedStyle(e, '::before').backgroundColor);
  expect(await dot('Whole Foods')).toBe(BLUE);
  expect(await dot('Corner Bistro')).toBe(PINK);
  expect(await dot('Paycheck')).toBe(DAY.light.good);
  expect(await dot('Pharmacy')).toBe('rgb(225, 29, 72)'); // Health is rose #E11D48, not green
  expect(await list.locator('.tx-item', { hasText: 'Paycheck' }).first().locator('.tx-amt .money').first().evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.good);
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
  await expect(more.locator('summary')).toHaveText(/^2 more categories2% of purchases\$34\.48$/); // Phase 29: with their sum, the ring's grey part
  await more.locator('summary').click();
  await expect(more.locator('.ring-row')).toHaveText([/Health1% of purchases\$18\.99/, /Subscriptions1% of purchases\$15\.49/]);
  await expect(ring).toContainText('Recorded spending only, budgeted or not. Shares are of purchases.');
  await expect(ring.locator('.ring-wrap > svg')).toHaveAttribute('aria-hidden', 'true'); // the list says it in words
  // owner: budgets first; the ring comes after the Budgets and Not budgeted lists
  expect((await ring.boundingBox())!.y).toBeGreaterThan((await page.getByRole('heading', { name: 'Budgets' }).boundingBox())!.y);
  expect((await ring.boundingBox())!.y).toBeGreaterThan((await page.getByRole('heading', { name: 'Not budgeted' }).boundingBox())!.y);
});

test('Budget tiles (Phase 27): the liquid fills to the share spent (26% for Groceries) and keeps the words', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const row = page.getByTestId('budget-cat_groceries');
  const fill = row.locator('.liquid');
  const share = async () => { const [t, f] = [(await row.boundingBox())!, (await fill.boundingBox())!]; return ((t.y + t.height - f.y) / t.height) * 100; }; // where the liquid's top stands (the clear glass shows a thin strip of sky under it)
  await expect(fill).toHaveRole('img');
  await expect(fill).toHaveAccessibleName('26% of budget spent');
  await expect.poll(share).toBeCloseTo(26, 0); // $116.45 of $450.00
  await expect(row).toContainText('$333.55 left');
  await expect(row.getByRole('textbox', { name: 'Monthly budget for Groceries' })).toHaveValue('450.00');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(share).toBeCloseTo(26, 0);
});

// Phase 27: a budget tile's own icon is ink on the liquid; the category's colour is on the rows without a budget, so the five budgets are cleared first
test('no two categories share a colour: all 12 default categories on Budget, in both themes', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 1440, scheme);
    await go(page, '/budget');
    for (let n = 5; n > 0; n--) {
      await page.locator('.ltile').first().getByRole('textbox').fill('');
      await page.keyboard.press('Tab');
      await expect(page.locator('.ltile')).toHaveCount(n - 1);
    }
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

test('fix: Rent is a real colour, the ring’s blue (no grey ring)', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  // Phase 29: the row's mark and its part of the ring are the same colour, #2559DB
  expect(await page.getByTestId('ring-cat_housing').locator('.ring-dot').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(37, 89, 219)');
  expect(await page.locator('.ring-seg').first().evaluate((e) => getComputedStyle(e).stroke)).toBe('rgb(37, 89, 219)');
});

test('the low point on the timeline: under its ring where it fits, never over Today or the last day, at every width', async ({ page }) => {
  await sample(page);
  const low = page.getByTestId('sts-low');
  await expect(low).toHaveText('Lowest Dec 1: $2,621.42');
  for (const w of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    await expect.poll(async () => {
      const b = (await low.boundingBox())!;
      const others = await page.locator('.tl .tl-bot:not(.tl-lowest)').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
      return others.filter(([x, y, ww, h]) => b.x < x! + ww! && x! < b.x + b.width && b.y < y! + h! && y! < b.y + b.height).length;
    }, { message: `${w}` }).toBe(0);
    // measured together, once the new width has been laid out
    const gap = () => page.evaluate(() => {
      const [b, r] = ['sts-low', 'timeline-low'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect());
      return { below: b!.y - r!.bottom, off: Math.abs(b!.x + b!.width / 2 - (r!.x + r!.width / 2)) };
    });
    await expect.poll(async () => (await gap()).below, { message: `${w}` }).toBeGreaterThan(0);
    if (w >= 768) await expect.poll(async () => (await gap()).off, { message: `${w}` }).toBeLessThan(3); // centred on its ring
  }
});
