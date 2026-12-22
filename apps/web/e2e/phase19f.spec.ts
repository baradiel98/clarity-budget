import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast } from './helpers';

/**
 * Phase 19f (owner, with an iOS 26 screenshot: "is very glass, the one you have is matte, you can add it as an extra
 * option"): a third bar style, Clear. Final look, the owner's pick from four rendered options (B, fully clear): no blur, a 14 %
 * tint, the page bending near the rims, a dark pill on the current tab, no shadow, no glossy ring, no colour fringe. Phone width 390 × 844. Expected values come from boardui.css's Phase 19f block:
 *   light: 16 % white, no blur (saturate 160 % only), ink names (rgb(11, 18, 32)) with a white halo;
 *   dark (revised to the owner's Reddit dark screenshot): 16 % neutral grey (no shadow, sheen or matte), no blur, a dark lens (55 % black), names
 *   rgb(245, 245, 245) with a black halo.
 * Readability on clear glass rests on the halo, so it is checked as the name against its halo colour (hand checks:
 * ink on white 18.7:1, accent #2457D6 on white 6.2:1, rgb(245) on black 19.3:1), not as the fill over the page.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
async function choose(page: Page, label: 'Liquid' | 'Clear' | 'Classic') {
  await go(page, '/settings');
  const group = page.getByRole('group', { name: 'Bar style' });
  await expect(group.getByRole('button')).toHaveText(['Clear', 'Liquid', 'Classic']);
  await group.getByRole('button', { name: label }).click();
  await expect(group.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
}
/** every tab name (and each top-bar surface) against the first colour of its halo, worst case */
const haloContrast = (page: Page) => page.evaluate(() => {
  const parse = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const lum = (rgb: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(rgb[0]!) + 0.7152 * f(rgb[1]!) + 0.0722 * f(rgb[2]!); };
  let worst = Infinity;
  for (const el of document.querySelectorAll('.tabbar .tab, .appbar .lg-surface')) {
    const cs = getComputedStyle(el);
    const halo = cs.textShadow.match(/rgba?\([^)]*\)/);
    if (!halo) return 0; // no halo: fail
    const [a, b] = [lum(parse(cs.color)), lum(parse(halo[0]))].sort((x, y) => y - x);
    worst = Math.min(worst, (a! + 0.05) / (b! + 0.05));
  }
  return worst;
});

test('Clear: same shapes as Liquid, see-through glass, haloed names; switching back restores Liquid', async ({ page }) => {
  await sample(page);
  await choose(page, 'Clear');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('clear');
  // the Liquid arrangement: menu circle on the left, Ask and Capture in one pill
  expect(await page.locator('.appbar button, .appbar a').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
  expect(await css(page, '.appbar-menu', 'border-radius')).toBe('50%');
  expect(await css(page, '.tabbar', 'border-radius')).toBe('999px');
  // the material: 14 % white (Liquid is 62 %), no blur (Liquid 16 px): the page stays sharp and is only bent at the rims
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) expect(await css(page, sel, 'background-color')).toBe('rgba(255, 255, 255, 0.14)');
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) saturate\(1\.6\)$/);
  // the refraction filter for Clear: no blur at all (owner chose fully clear, option B) and no colour split (the owner's
  // recording shows none on the resting bar)
  const f = page.locator('.liquid-glass-defs filter').last();
  expect(await f.locator('feGaussianBlur').count()).toBe(0);
  expect(await f.locator('feColorMatrix').count()).toBe(0);
  // no glossy ring around the bar (owner: "the outside bar has a glossy white line which is what I don't like")
  expect(await page.locator('.tabbar').evaluate((e) => getComputedStyle(e, '::after').backgroundImage)).toBe('none');
  // and no shadow around it
  expect(await css(page, '.tabbar', 'box-shadow')).not.toMatch(/0px 8px 24px/);
  await expect.poll(() => page.locator('.tabbar, .appbar .lg-surface').evaluateAll((els) => els.map((e) => /^url\("#liquid-glass-\d+"\)/.test(getComputedStyle(e).backdropFilter)))).toEqual([true, true, true]);
  // names: ink with a white halo; the current one the accent; icons haloed too
  const tab = page.locator('.tabbar .tab:not([aria-current])').first();
  expect(await tab.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(11, 18, 32)');
  expect(await tab.evaluate((e) => getComputedStyle(e).textShadow)).toMatch(/^rgb\(255, 255, 255\) 0px 0px 1px/);
  expect(await tab.locator('svg').evaluate((e) => getComputedStyle(e).filter)).toMatch(/^drop-shadow\(rgb\(255, 255, 255\)/);
  expect(await page.locator('.tabbar .tab[aria-current]').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(36, 87, 214)');
  expect(await haloContrast(page)).toBeGreaterThanOrEqual(4.5);
  // the tabs still work
  await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByRole('heading', { name: 'Budget', level: 1 })).toBeVisible();

  await choose(page, 'Liquid');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBeUndefined();
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.62)');
  expect(await css(page, '.tabbar .tab', 'text-shadow')).toBe('none');
});

test('Clear in dark: near-clear glass, a dark lens, bright names with a black halo', async ({ page }) => {
  await sample(page, 'dark');
  await choose(page, 'Clear');
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(120, 120, 128, 0.24)'); // Phase 19j: grey enough for the dark pill to show (was 14 %)
  // owner: no glossy white line around the bar in dark; just a faint hairline
  expect(await page.locator('.tabbar').evaluate((e) => getComputedStyle(e, '::after').backgroundImage)).toBe('none');
  expect(await css(page, '.tabbar', 'border-top-color')).toBe('rgba(255, 255, 255, 0.12)');
  expect(await css(page, '.tabbar', 'box-shadow')).not.toMatch(/rgba\(0, 0, 0, 0\.[1-9]/);
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) saturate\(1\.5\)$/);
  expect(await css(page, '.tabbar .tab-lens', 'background-color')).toBe('rgba(0, 0, 0, 0.72)'); // Phase 19j: a near-black pill (was 45 %)
  const tab = page.locator('.tabbar .tab:not([aria-current])').first();
  expect(await tab.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(215, 215, 218)');
  expect(await tab.evaluate((e) => getComputedStyle(e).textShadow)).toMatch(/^rgba\(0, 0, 0, 0\.5\) 0px 0px 1px/);
  expect(await page.locator('.tabbar .tab[aria-current]').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(242, 242, 244)');
  // the current icon matches its name (light grey), as in the recording
  expect(await page.locator('.tabbar .tab[aria-current] svg').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(242, 242, 244)');
  expect(await haloContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('Clear with more contrast: solid bars, like the other styles', async ({ page }) => {
  await sample(page);
  await choose(page, 'Clear');
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) expect(await css(page, sel, 'background-color')).toBe('rgb(255, 255, 255)');
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});
