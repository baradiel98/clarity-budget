import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast, useLiquid, DAY, startOver } from './helpers';

/**
 * Phase 19d (owner: "in mobile I want the bottom bar and the top bar to look like this, very liquid, maybe we can give
 * the customer a way to choose"; answers: both apps, Settings → Preferences, Liquid by default). Phone width 390 × 844.
 * Expected values come from boardui.css's Phase 19d block (hand checks written there):
 *   Liquid: 62 % white glass, blur 16 px, ink labels (#0B1220 = rgb(11, 18, 32)), labels ≥ 4.5:1 in the worst case.
 *   Classic: the white surface docked to the bottom edge, square, no blur; the name "Clarity" at the top left.
 */
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
async function choose(page: Page, label: 'Liquid' | 'Classic') {
  await go(page, '/settings#preferences');
  await page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: label }).click();
  await expect(page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
}

test('Liquid (picked in Settings): menu circle on the left, one pill with Ask and Capture then Add on the right, clearer glass bar', async ({ page }) => {
  await sample(page);
  await useLiquid(page);
  const bar = page.locator('.appbar');
  // order on screen and for the keyboard: More, then Ask Clarity and Clarity Capture
  await expect(bar.locator('button, a')).toHaveText(['', '', '', '']);
  expect(await bar.locator('button, a').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
  const more = await box(page, '.appbar-menu');
  const pill = await box(page, '.appbar-pill');
  expect([Math.round(more.width), Math.round(more.height)]).toEqual([46, 46]);
  expect(Math.round(more.x)).toBe(16); // the page gutter
  expect(Math.round(pill.height)).toBe(46);
  const addBtn = await box(page, '.appbar-add');
  expect(Math.round(addBtn.x + addBtn.width)).toBe(390 - 16);
  expect(pill.x + pill.width).toBeLessThan(addBtn.x);
  expect(await css(page, '.appbar-menu', 'border-radius')).toBe('50%');
  expect(await css(page, '.appbar-pill', 'border-radius')).toBe('999px');
  // the pill's buttons paint nothing of their own (the pill is the glass), and keep 44 px targets
  for (const b of await page.locator('.appbar-pill .ibtn').all()) {
    expect(await b.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).backdropFilter, getComputedStyle(e).boxShadow])).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none']);
    const r = (await b.boundingBox())!;
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([44, 44]);
  }
  // the bottom bar: 62 % white, a sheen, blur 16 px; ink names; still a floating pill
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.62)');
  expect(await css(page, '.tabbar', 'background-image')).toMatch(/^linear-gradient\(/);
  expect(await css(page, '.tabbar', 'backdrop-filter')).toMatch(/blur\(16px\) saturate\(1\.9\)$/);
  expect(await css(page, '.tabbar', 'border-radius')).toBe('999px');
  expect(await page.locator('.tabbar .tab:not([aria-current])').first().evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  // Chromium also bends the backdrop at the rims of the bar, the circle and the pill
  await expect.poll(() => page.locator('.tabbar, .appbar .lg-surface').evaluateAll((els) => els.map((e) => /^url\("#liquid-glass-\d+"\)/.test(getComputedStyle(e).backdropFilter)))).toEqual([true, true, true]);
  await page.locator('.appbar-menu').click();
  await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
});

test('Liquid on an iPhone (Safari): the blur, sheen and rim are there; no refraction, nothing blank', async ({ browser }) => {
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined }));
  const page = await ctx.newPage();
  await sample(page);
  await useLiquid(page);
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) {
    expect(await css(page, sel, 'backdrop-filter')).toBe('blur(16px) saturate(1.9)');
    expect(await css(page, sel, 'background-color')).toBe('rgba(255, 255, 255, 0.62)');
  }
  expect(await page.locator('.liquid-glass-defs filter').count()).toBe(0);
  await ctx.close();
});

test('Classic (the default since Phase 23): solid bars docked to the edges, the screen’s title at the top, no glass; Liquid can be picked', async ({ page }) => {
  await sample(page);
  await choose(page, 'Classic');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('classic');
  const bar = page.locator('.appbar');
  await expect(bar.locator('.appbar-title')).toHaveText('Friday, Nov 13');
  await expect(bar.locator('.appbar-title')).toBeVisible();
  expect(await bar.locator('.ibtn').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['Ask Clarity', 'More']); // Capture is in More and on Transactions' wide header
  expect(await css(page, '.appbar', 'background-color')).toBe(DAY.light.bg); // Phase 27: the sky's own colour
  expect(await css(page, '.appbar .appbar-title', 'color')).toBe(DAY.light.text);
  for (const b of await bar.locator('.ibtn').all()) {
    const r = (await b.boundingBox())!;
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([44, 44]);
    expect(await b.evaluate((e) => getComputedStyle(e).backdropFilter)).toBe('none');
  }
  const tb = await box(page, '.tabbar');
  expect([Math.round(tb.x), Math.round(tb.width), Math.round(tb.y + tb.height)]).toEqual([0, 390, 844]); // edge to edge, on the bottom
  expect(await css(page, '.tabbar', 'border-radius')).toBe('0px');
  expect(await css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  expect(await css(page, '.tabbar', 'background-color')).toBe(DAY.light.surface);
  expect(await css(page, '.tabbar', 'background-image')).toBe('none');
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  // Add is in the top bar, at its right end
  const add = await box(page, '.appbar-add');
  expect([Math.round(add.width), Math.round(add.height), Math.round(add.x + add.width)]).toEqual([44, 44, 390 - 16]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  // the tabs still work
  await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByRole('heading', { name: 'Budget', level: 1 })).toBeVisible();

  await choose(page, 'Liquid');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBeUndefined();
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\)/);
  await expect(page.locator('.appbar-menu')).toBeVisible();
});

test('Classic in dark (Dim): the Dim surface (Phase 24), labels ≥ 4.5:1', async ({ page }) => {
  await sample(page, 390, 'dark');
  await choose(page, 'Classic');
  expect(await css(page, '.tabbar', 'background-color')).toBe(DAY.dark.surface);
  expect(await css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('Liquid in dark keeps the 68 % veil and bright names (≥ 4.5:1); only the blur changes', async ({ page }) => {
  await sample(page, 390, 'dark');
  await useLiquid(page);
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(12, 15, 21, 0.68)');
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/blur\(16px\) saturate\(1\.7\)$/);
  expect(await page.locator('.tabbar .tab:not([aria-current])').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(235, 235, 235)');
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('more contrast: both styles are solid', async ({ page }) => {
  await sample(page);
  await useLiquid(page);
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) await expect.poll(() => css(page, sel, 'background-color')).toBe(DAY.light.surface); // once its 1 ms colour transition ends
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await choose(page, 'Classic');
  expect(await css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  expect(await css(page, '.tabbar', 'background-color')).toBe(DAY.light.surface);
  expect(await css(page, '.appbar', 'background-color')).toBe(DAY.light.bg); // solid too
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('wide screens: the setting changes nothing (sidebar, no phone bars)', async ({ page }) => {
  await sample(page, 1280);
  await choose(page, 'Classic');
  await expect(page.locator('.appbar')).toBeHidden();
  await expect(page.locator('.tabnav')).toBeHidden();
  await expect(page.locator('.sidebar')).toBeVisible();
});
