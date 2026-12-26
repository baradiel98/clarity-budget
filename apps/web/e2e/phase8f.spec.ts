import { expect, test, type Page } from '@playwright/test';
import { openDetails, startOver } from './helpers';

/**
 * Phase 8F: Home hierarchy and navigation (Chromium, production build; sample data, Fri, Nov 13, 2026). Safe to Spend
 * stays the first and largest figure; Ask Clarity and Clarity Capture are two small actions beside the date; Insights
 * gets one entry only with findings; Ask and Insights are in the sidebar and in the compact More menu. Values here are
 * read from the page and checked against each other (e.g. the account rows against the totals they make up).
 */
const SHOTS = process.env.SHOTS_DIR;
const WIDTHS = [320, 390, 768, 834, 1080, 1280, 1440];
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light', height = 1000) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, '')) * 100);

for (const scheme of ['light', 'dark'] as const) {
  for (const width of WIDTHS) {
    test(`Home at ${width}px (${scheme}): Safe to Spend first and largest; actions small; every figure still there; no overflow; navigation not clipped`, async ({ page }) => {
      await sample(page, width, scheme);
      const sts = await box(page, 'safe-to-spend');
      // Phase 10G: up to 900 px, Ask and Capture are in the top bar (above everything); wider, beside the date
      const narrow = width <= 900;
      const ask = narrow ? (await page.locator('.appbar').getByRole('link', { name: 'Ask Clarity' }).boundingBox())! : await box(page, 'home-ask');
      // Phase 23: on phones Capture is in More (Classic bars); the top bar's second small button is Add
      const cap = narrow ? (await page.locator('.appbar').getByRole('button', { name: 'Add Transaction' }).boundingBox())! : await box(page, 'capture-launch');
      // the actions sit above the overview but are small: shorter than the Safe to Spend figure, and the figure's font is the largest on the page
      expect(ask.y + ask.height).toBeLessThanOrEqual(sts.y);
      expect(Math.max(ask.height, cap.height)).toBeLessThan(sts.height + 1);
      expect(Math.min(ask.height, cap.height)).toBeGreaterThanOrEqual(width <= 767 ? 44 : 36); // touch targets on phones
      const sizes = await page.evaluate(() => ({ sts: parseFloat(getComputedStyle(document.querySelector('[data-testid="safe-to-spend"]')!).fontSize), ask: parseFloat(getComputedStyle(document.querySelector(innerWidth <= 900 ? '.appbar .ibtn' : '[data-testid="home-ask"]')!).fontSize) }));
      expect(sizes.sts).toBeGreaterThan(sizes.ask * 2);
      expect(await page.locator('.home11 section').first().getAttribute('data-testid')).toBe('sts-group');
      await openDetails(page); // Phase 11B: Safe to Spend leads Home
      // financial information intact
      for (const id of ['sts-low', 'sts-next', 'why-sts', 'available-cash', 'month-end', 'lowest', 'upcoming', 'upcoming-later-toggle', 'home-budget', 'bank-today']) await expect(page.getByTestId(id)).toBeVisible(); // Phase 11B: Later is folded
      await expect(page.getByRole('button', { name: 'Can I afford this?' })).toBeVisible();
      // the accounts behind the recorded balance: checking is the only spendable account, so it IS the recorded balance; the card row is what is owed
      const rows = page.getByTestId('bank-today').getByRole('listitem');
      await expect(rows).toHaveCount(3); // checking, savings, then the card
      await expect(rows.nth(0)).toContainText('Everyday Checking');
      expect(cents((await rows.nth(0).locator('.num').textContent())!)).toBe(cents((await page.getByTestId('available-cash').textContent())!));
      await expect(rows.nth(2)).toContainText('Visa Card');
      await expect(rows.nth(2)).toContainText('owed');
      const owedLine = (await page.locator('[data-testid="recorded-balance"] .h11-fs').textContent())!;
      expect(owedLine).toContain(((await rows.nth(2).locator('.num').textContent())!).replace(/\s*owed$/, ''));
      expect(await noSideScroll(page)).toBe(true);
      // navigation fully on screen
      if (width <= 900) {
        const tabs = await page.getByRole('navigation', { name: 'Main (compact)' }).boundingBox();
        expect(tabs!.x).toBeGreaterThanOrEqual(0);
        expect(tabs!.x + tabs!.width).toBeLessThanOrEqual(width);
        await expect(page.locator('.appbar').getByRole('button', { name: 'Add Transaction' })).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('button', { name: 'More', exact: true })).toBeInViewport(); // Phase 10G: More is in the top bar
      } else {
        await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Ask Clarity' })).toBeInViewport();
        await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Insights' })).toBeInViewport();
      }
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/8f-home-${width}-${scheme}.png`, fullPage: true });
    });
  }
}

test('sidebar: Ask Clarity and Insights once each; each opens its page and is marked current; existing items unchanged', async ({ page }) => {
  await sample(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText([/Home/, /Transactions/, /Budget/, /Planning/, /Reports/, /Net worth/, /Insights/, /Ask Clarity/, /Clarity Capture/, /Import Statement/, /Settings/, /Stored only on this device/]);
  for (const [name, path, h1] of [['Ask Clarity', '/ask', 'Ask Clarity'], ['Insights', '/insights', 'Insights']] as const) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }
});

test('compact navigation (390px): More lists the tools (Insights, Ask Clarity, …; Reports is a tab since Phase 11A); each opens; More is marked current there', async ({ page }) => {
  await sample(page, 390);
  // Phase 10G: More is in the phone top bar
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'More' });
  await expect(dialog.getByRole('link')).toHaveText([/^Net worth/, 'Insights', 'Ask Clarity', 'Clarity Capture', 'Import Statement', 'Settings', 'Privacy Center']); // Phase 10B order + Net worth (19a), Reports now a tab (11A)
  expect(await noSideScroll(page)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/8f-more-390.png` });
  await dialog.getByRole('link', { name: 'Ask Clarity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ask Clarity' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Insights' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();
});

test('deep links still open their pages directly: /ask, /insights, /capture, /what-if, /planning', async ({ page }) => {
  await sample(page);
  for (const [path, h1] of [['/ask', 'Ask Clarity'], ['/insights', 'Insights'], ['/capture', 'Clarity Capture'], ['/what-if', /What-if|What if/], ['/planning', 'Planning']] as const) {
    await go(page, path);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
  }
});

test('Home actions: Ask Clarity and Clarity Capture open their pages; What-if and Planning entry points still work', async ({ page }) => {
  await sample(page);
  await page.getByTestId('home-ask').click();
  await expect(page).toHaveURL(/\/ask$/);
  await go(page, '/');
  await page.getByTestId('capture-launch').click();
  await expect(page).toHaveURL(/\/capture$/);
  await go(page, '/');
  // Phase 11B: Home reaches Planning from the bills checklist (Later › See all in Planning)
  await page.getByTestId('upcoming-later-toggle').click();
  await page.getByRole('button', { name: 'See all in Planning' }).click();
  await expect(page).toHaveURL(/\/planning$/);
  await page.getByTestId('whatif-entry').click();
  await expect(page).toHaveURL(/\/what-if$/);
});

test('keyboard: from the top of Home, Tab reaches Ask Clarity and Clarity Capture before Safe to Spend’s actions, each with a visible focus ring; Enter opens', async ({ page }) => {
  await sample(page);
  await page.locator('main').focus().catch(() => undefined);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const order: string[] = [];
  for (let i = 0; i < 40 && order.length < 60; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => { const a = document.activeElement as HTMLElement; return a.dataset.testid ?? a.textContent?.trim() ?? ''; });
    order.push(id);
    if (id === 'home-afford') break;
  }
  // Phase 11B: Safe to Spend's actions are its ⓘ (why-sts), then "Can I afford this?" as the group's last row
  const ask = order.indexOf('home-ask'), cap = order.indexOf('capture-launch'), why = order.indexOf('why-sts'), afford = order.indexOf('home-afford');
  expect([ask > -1, cap === ask + 1, why > cap, afford > why]).toEqual([true, true, true, true]);
  await page.getByTestId('home-ask').focus();
  const ring = await page.getByTestId('home-ask').evaluate((el) => { const s = getComputedStyle(el); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none'; });
  expect(ring).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ask$/);
});

test('short desktop window (1280×640): the sidebar keeps every item reachable', async ({ page }) => {
  await sample(page, 1280, 'light', 640);
  const s = await page.locator('.sidebar').evaluate((el) => ({ overflow: getComputedStyle(el).overflowY, fits: el.scrollHeight <= el.clientHeight }));
  expect(s.overflow === 'auto' || s.fits).toBe(true);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' })).toBeInViewport();
});
