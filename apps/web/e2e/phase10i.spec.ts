import { expect, test, type Page } from './test';
import { tabLabelWorstContrast, useBars, useLiquid, DAY, startOver } from './helpers';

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
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main (compact)' });

test('the timeline (Phase 23: in the Safe to Spend card): described in words, paydays above, bills below, the low point where Safe to Spend says it is', async ({ page }) => {
  await sample(page);
  const rw = page.getByTestId('sts-group').getByTestId('timeline');
  await expect(rw.getByTestId('sts-low')).toHaveText('Lowest Dec 1: $2,621.42');
  await expect(rw.getByRole('img')).toHaveAccessibleName('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
  await expect(rw.locator('.tl-pay')).toHaveCount(4);
  await expect(rw.locator('.tl-bill')).toHaveCount(9);
  expect(await page.getByTestId('timeline-low').evaluate((e) => (e as HTMLElement).style.left)).toBe('37.5%');
  await expect(page.getByTestId('timeline-low')).not.toHaveClass(/short/); // the low point stays above zero
  // marks sit inside the timeline (they are centred on the path's ends, 22 px in), and no label leaves it
  const pic = (await rw.boundingBox())!;
  for (const t of await rw.locator('.tl-pay, .tl-bill').all()) {
    const b = (await t.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(pic.x - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(pic.x + pic.width + 1);
  }
  const line = (await rw.boundingBox())!;
  for (const t of await rw.locator('.tl-t:visible').all()) {
    const b = (await t.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(line.x - 0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(line.x + line.width + 0.5);
  }
  await go(page, '/planning');
  await expect(page.getByTestId('timeline-low')).toHaveCount(0); // once in the app: on Home
});

test('Home on phones (Phase 24): Safe to Spend, Next up, Budgets, Your bank should show; Safe to Spend on the sky (Phase 27); today is the page title', async ({ page }) => {
  await sample(page);
  const ys = [];
  for (const sel of ['[data-testid="sts-group"]', '.upcoming-card', '[data-testid="home-budget"]', '[data-testid="bank-today"]']) ys.push((await page.locator(sel).boundingBox())!.y);
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  expect(await page.locator('[data-testid="sts-group"]').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderRadius, getComputedStyle(e).color, getComputedStyle(e).paddingLeft])).toEqual(['rgba(0, 0, 0, 0)', '0px', DAY.light.text, '4px']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday, Nov 13');
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 }); // Clear: the title is on the page
  await expect(page.locator('.appbar-title')).toHaveCount(0);
  await useBars(page, 'Classic');
  await expect(page.locator('.appbar-title')).toHaveText('Friday, Nov 13'); // Classic: in the top bar
});

test('recent transactions are on Transactions, one tap away, not repeated on Home (Phase 23)', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('recent')).toHaveCount(0);
  await expect(page.locator('.home11')).not.toContainText('Whole Foods');
  await nav(page).getByRole('link', { name: 'Transactions' }).click();
  const rows = page.getByTestId('tx-list').locator('.tx-item');
  await expect(rows.first()).toContainText('Whole Foods'); // newest first (Nov 12)
  const g = (await page.getByTestId('tx-list').boundingBox())!;
  for (const r of await rows.all()) { const b = (await r.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(g.x - 0.5); expect(b.x + b.width).toBeLessThanOrEqual(g.x + g.width + 0.5); }
});

test('Transactions: the month and its net, then income and spending in words', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  const t = page.getByTestId('tx-totals');
  await expect(t.locator('.tx-line').first()).toHaveText('November 2026+$136.27');
  await expect(t.locator('.tx-line').last()).toHaveText('$1,860.00 income, $1,723.73 spendingnet');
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

test('tab bar: Classic stays put; Liquid hides on scroll down and returns on scroll up or keyboard focus; Add stays visible throughout', async ({ page }) => {
  await sample(page);
  await useBars(page, 'Classic');
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  const n = nav(page);
  const add = page.locator('.appbar').getByRole('button', { name: 'Add Transaction' });
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 700);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  await expect(n.locator('.tabbar')).toBeInViewport({ ratio: 1 });
  await expect(n).not.toHaveClass(/tabs-hidden/);
  await useLiquid(page);
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.mouse.wheel(0, 700);
  await expect(n).toHaveClass(/tabs-hidden/);
  await expect(add).toBeInViewport();
  await expect(add).toBeVisible();
  await page.mouse.wheel(0, -200);
  await expect(n).not.toHaveClass(/tabs-hidden/);
  await page.mouse.wheel(0, 200); // not to the end of the page, where the bar returns
  await expect(n).toHaveClass(/tabs-hidden/);
  await n.getByRole('link', { name: 'Home' }).focus();
  await expect(n).not.toHaveClass(/tabs-hidden/);
  await expect(n.locator('.tabbar')).toBeInViewport();
});

for (const style of ['Clear', 'Liquid'] as const) test(`tab bar, ${style}: it leaves as before (260 ms) and is solid 80 ms after it starts back, on the same slide (owner, 2026-12-27)`, async ({ page }) => {
  await sample(page);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' }); // sample() asks for less motion, where the bar comes and goes at once
  await useBars(page, style);
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.waitForTimeout(1200); // the glass has drawn itself: it has a rule of its own
  /** What the browser runs, not only what the styles say: a stronger rule once kept the old fade. */
  const runs = (y: number) => page.evaluate((y) => new Promise<Record<string, number>>((done) => {
    const bar = document.querySelector('.tabnav .tabbar')!, seen: Record<string, number> = {};
    bar.addEventListener('transitionrun', (e) => { if (e.target !== bar) return; for (const a of bar.getAnimations() as CSSTransition[]) seen[a.transitionProperty] = a.effect!.getTiming().duration as number; });
    scrollTo(0, y);
    setTimeout(() => done(seen), 700);
  }), y);
  expect(await runs(500)).toMatchObject({ transform: 360, opacity: 260 });
  await expect(nav(page)).toHaveClass(/tabs-hidden/);
  expect(await runs(300)).toMatchObject({ transform: 360, opacity: 80 });
  await expect(nav(page)).not.toHaveClass(/tabs-hidden/);
});

test('glass tab bar: labels at least 4.5:1 over anything beneath it; Add is a 44 px circle in the top bar', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 390, scheme);
    await useLiquid(page);
    expect(await tabLabelWorstContrast(page), scheme).toBeGreaterThanOrEqual(4.5);
    const add = page.locator('.appbar').getByRole('button', { name: 'Add Transaction' });
    const r = (await add.boundingBox())!;
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([44, 44]);
    expect(await add.evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
    await expect(nav(page).getByRole('button')).toHaveCount(0); // nothing floats over the page any more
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

test.describe('the slider under a finger (Phase 33)', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('it stays under the finger, never jumps, and the tap after a slide counts', async ({ page }) => {
    await sample(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
    const mid = async (name: string) => { const b = (await nav(page).getByRole('link', { name }).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const lens = () => page.locator('.tab-lens').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; });
    /** Where the slider's middle is along the bar at every frame until `steps`, in the bar's own px: the whole bar swells under a finger. */
    const watch = () => page.evaluate(() => {
      const w = window as unknown as { seen: number[]; on: boolean };
      w.seen = []; w.on = true;
      const f = () => { const bar = document.querySelector<HTMLElement>('.tabbar')!, b = bar.getBoundingClientRect(), r = document.querySelector('.tab-lens')!.getBoundingClientRect(); w.seen.push((r.left + r.width / 2 - b.left) / (b.width / bar.offsetWidth)); if (w.on) requestAnimationFrame(f); };
      f();
    });
    const steps = () => page.evaluate(() => { const w = window as unknown as { seen: number[]; on: boolean }; w.on = false; return w.seen.slice(1).map((v, i) => v - w.seen[i]!); });

    // from Home, along every tab, to between Planning and Reports; it drifts upwards as a thumb does
    const home = await mid('Home'), plan = await mid('Planning');
    await watch();
    await touch('touchStart', home.x, home.y);
    for (let i = 1; i <= 50; i++) { await touch('touchMove', home.x + ((plan.x + 12 - home.x) * i) / 50, home.y - i / 3); await page.waitForTimeout(8); }
    await expect.poll(async () => Math.abs((await lens()) - (plan.x + 12))).toBeLessThan(1);
    const along = await steps();
    expect(Math.min(...along)).toBeGreaterThan(-0.6); // never backwards
    await touch('touchEnd');
    await expect(page.getByRole('heading', { level: 1, name: 'Planning' })).toBeVisible();
    await expect.poll(async () => Math.abs((await lens()) - (await mid('Planning')).x)).toBeLessThan(0.6);

    // the very next tap opens its tab
    const budget = await mid('Budget');
    await page.touchscreen.tap(budget.x, budget.y);
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();

    // a finger that comes down far from the slider: it glides over instead of leaping
    await expect.poll(async () => Math.abs((await lens()) - (await mid('Budget')).x)).toBeLessThan(0.6);
    const h = await mid('Home'), far = (await lens()) - h.x;
    await watch();
    await touch('touchStart', h.x, h.y);
    await touch('touchMove', h.x + 10, h.y);
    await expect.poll(async () => Math.abs((await lens()) - (h.x + 10))).toBeLessThan(3); // Home is at the end: the slider stops at the row's edge
    const over = await steps();
    expect(over.filter((d) => d < -0.5).length).toBeGreaterThan(4);
    expect(Math.max(...over.map(Math.abs))).toBeLessThan(far * 0.6);
    // back over the tab that is open: nothing opens, and the slider rests on it
    const b = await mid('Budget');
    await touch('touchMove', b.x + 14, b.y);
    await touch('touchEnd');
    await expect.poll(async () => Math.abs((await lens()) - (await mid('Budget')).x)).toBeLessThan(0.6);
    await page.touchscreen.tap(h.x, h.y);
    await expect(nav(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });
});
