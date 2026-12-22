import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 21 (owner: "use these two app UIs and Copilot Money as examples"): the references refresh. Presentation only;
 * the figures are the engine's. Sample data, Fri, Nov 13, 2026. Hand-checked:
 *   Budget: budgeted $960.00, spent $239.25 → 23,925 × 100 / 96,000 = 24.92 → 25 % of the budget spent.
 *   Reports, November so far: income $1,860.00, spending $1,723.73 → net +$136.27; the spending gauge fills
 *   1,723.73 / 1,860.00 = 92.7 % of its 270° track, the income gauge 100 %.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('Budget: the headline shows left, then spent of budgeted; the bar says the share spent and marks today', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const head = page.locator('.statement');
  await expect(head.getByTestId('budget-left')).toHaveText('$720.75');
  await expect(head.locator('.bh-of')).toHaveText('$239.25 spent of $960.00');
  await expect(head.getByTestId('budget-spent')).toHaveText('$239.25');
  await expect(head.getByTestId('budget-total')).toHaveText('$960.00');
  const bar = head.getByRole('img');
  await expect(bar).toHaveAttribute('aria-label', '25% of the budget spent, 43% of the month gone');
  const [track, fill] = [(await bar.boundingBox())!, (await bar.locator('> span').boundingBox())!];
  expect((fill.width / track.width) * 100).toBeCloseTo(25, 0);
  await expect(page.getByTestId('budget-today')).toHaveText('Today');
  await expect(page.getByTestId('budget-today')).toBeVisible();
});

test('Budget tiles read "spent of" beside the budget, on phones and wide screens (Phase 27: no column heads)', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/budget');
  const row = page.getByTestId('budget-cat_groceries');
  const words = row.locator('.tile-of');
  await expect(words).toContainText('$116.45 spent of');
  expect(await noSideways(page)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(words).toBeVisible();
  await expect(words).toContainText('$116.45 spent of');
  await expect(page.locator('.budget-row.head')).toHaveCount(0);
});

test('Reports: the chosen month is lit with a dashed guide at its spending; gauges show income, spending and net', async ({ page }) => {
  await sample(page);
  await go(page, '/reports');
  const nov = page.getByTestId('bar-2026-11');
  await expect(nov).toHaveAttribute('aria-pressed', 'true');
  await expect(nov).toHaveClass(/\bon\b/);
  await expect(page.locator('.bar-guide em')).toHaveText('$1,723.73');
  const gauges = page.getByTestId('report-gauges');
  await expect(gauges).toContainText('Income$1,860.00');
  await expect(gauges).toContainText('Spending$1,723.73');
  await expect(page.getByTestId('report-net')).toHaveText('+$136.27');
  // the rings share one scale: income full, spending 1,723.73 / 1,860.00 of the 270° track
  const arcs = await gauges.locator('.g-fill').evaluateAll((els) => els.map((e) => e.getAttribute('stroke-dasharray')!.split(' ').map(Number)[0]!));
  const track = 2 * Math.PI * 26 * 0.75;
  expect(arcs[0]).toBeCloseTo(track, 3);
  expect(arcs[1]).toBeCloseTo(track * (172373 / 186000), 3);
  expect(arcs[2]).toBeCloseTo(track * (13627 / 186000), 3);
  // choosing October moves the light and the guide; the guide reads October's spending from its own bar's label
  const oct = page.getByTestId('bar-2026-10');
  await oct.click();
  await expect(oct).toHaveClass(/\bon\b/);
  await expect(nov).not.toHaveClass(/\bon\b/);
  const octSpending = (await oct.getAttribute('aria-label'))!.match(/spending (\$[\d,.]+)/)![1]!;
  await expect(page.locator('.bar-guide em')).toHaveText(octSpending);
  await expect(gauges).toContainText(`Spending${octSpending}`);
});

test('Reports gauges and bars fit a 320 px phone in Spanish, no sideways scroll', async ({ page }) => {
  await sample(page, 320);
  await page.evaluate(() => localStorage.setItem('clarity.language', 'es'));
  await page.reload();
  await page.getByRole('button', { name: 'Explorar datos de ejemplo' }).click();
  await go(page, '/reports');
  await expect(page.getByTestId('report-gauges')).toContainText('Ingresos');
  await expect(page.getByTestId('report-gauges')).toContainText('Neto');
  expect(await noSideways(page)).toBe(0);
  for (const amt of await page.locator('.gauge .g-amt').all()) {
    const fits = await amt.evaluate((e) => e.scrollWidth <= (e.parentElement as HTMLElement).clientWidth + 1);
    expect(fits).toBe(true);
  }
});

test('Where it went: even segments with equal gaps; reduced motion draws everything at once', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const segs = page.getByTestId('spending-ring').locator('.ring-seg');
  expect(await segs.count()).toBeGreaterThan(1);
  // Phase 29: every end is square, and the space between neighbours is the same 3 units all the way round
  const at = await segs.evaluateAll((els) => els.map((e) => ({ cap: getComputedStyle(e).strokeLinecap, from: -Number(e.getAttribute('stroke-dashoffset')), len: Number(e.getAttribute('stroke-dasharray')!.split(' ')[0]) })));
  expect(at).toHaveLength(6); // five categories and the rest
  expect(new Set(at.map((a) => a.cap))).toEqual(new Set(['butt']));
  at.forEach((a, i) => expect((at[i + 1]?.from ?? at[0]!.from + 2 * Math.PI * 80) - a.from - a.len, `gap ${i}`).toBeCloseTo(3, 1));
  // reduced motion: the sweep is cut to the global 1 ms
  const dur = await segs.first().evaluate((e) => getComputedStyle(e).animationDuration);
  expect(dur).toBe('0.001s');
});

/** Phase 21c: chart animations start as the chart scrolls into view (src/ui/reveal.ts). */
test('Phase 21c: a chart below the fold waits complete with no animation, then sweeps in as it is scrolled to', async ({ page }) => {
  await sample(page, 390);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/reports');
  const gauges = page.getByTestId('report-gauges');
  await expect(gauges).toContainText('Income$1,860.00');
  const top = (await gauges.boundingBox())!.y;
  expect(top).toBeGreaterThan(844 * 1.1); // the premise: the gauges start well below the fold on a phone
  await expect(gauges).toHaveAttribute('data-reveal', 'wait');
  const fill = gauges.locator('.g-fill').first();
  expect(await fill.evaluate((e) => e.getAnimations().length)).toBe(0); // nothing runs (or waits) while out of sight
  expect(await fill.evaluate((e) => getComputedStyle(e).strokeDasharray)).not.toBe('0px, 999px'); // complete, not empty
  await gauges.scrollIntoViewIfNeeded();
  await expect(gauges).not.toHaveAttribute('data-reveal', 'wait');
  expect(await fill.evaluate((e) => e.getAnimations().map((a) => (a as CSSAnimation).animationName))).toEqual(['g-sweep']); // runs now, from the start
  await fill.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  await page.evaluate(() => scrollTo(0, 0));
  await gauges.scrollIntoViewIfNeeded();
  expect(await fill.evaluate((e) => e.getAnimations().map((a) => a.playState))).toEqual(['finished']); // once only: scrolling back does not replay it
});

test('Phase 21c: a chart on screen when the page opens animates at once; reduced motion marks nothing', async ({ page }) => {
  await sample(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await go(page, '/budget');
  const meter = page.locator('.statement .hero-meter');
  await expect(meter).toBeVisible();
  expect(await meter.getAttribute('data-reveal')).toBeNull();
  expect(await meter.locator('span').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('grow-x');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/reports');
  await expect(page.getByTestId('report-gauges')).toContainText('Income$1,860.00');
  expect(await page.locator('[data-reveal]').count()).toBe(0);
});
