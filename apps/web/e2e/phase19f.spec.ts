import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast, DAY, FROST, LENS, withoutWebGL2, startOver } from './helpers';

/**
 * Phase 19f (owner, with an iOS 26 screenshot: "is very glass, the one you have is matte, you can add it as an extra
 * option"): a third bar style, Clear. Final look, the owner's pick from four rendered options (B, fully clear): no blur, a 14 %
 * tint, the page bending near the rims, a dark pill on the current tab, no shadow, no glossy ring, no colour fringe. Phone width 390 × 844. Expected values come from boardui.css's Phase 19f block:
 *   light: 16 % white, no blur (saturate 160 % only), ink names (rgb(11, 18, 32)) with a white halo;
 *   dark (revised to the owner's Reddit dark screenshot): 16 % neutral grey (no shadow, sheen or matte), no blur, a dark lens (55 % black), names
 *   rgb(245, 245, 245) with a black halo.
 * Phase 27 (Daybreak, the approved preview): Clear is lightly frosted, 52 % of the surface and a 12 px blur, so the names need
 * no halo: they are measured on the frost itself, like the other styles.
 * Before that: readability on clear glass rests on the halo, so it is checked as the name against its halo colour (hand checks:
 * ink on white 18.7:1, accent #2457D6 on white 6.2:1, rgb(245) on black 19.3:1), not as the fill over the page.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
async function choose(page: Page, label: 'Liquid' | 'Clear' | 'Classic') {
  await go(page, '/settings#preferences');
  const group = page.getByRole('group', { name: 'Bar style' });
  await expect(group.getByRole('button')).toHaveText(['Clear', 'Liquid', 'Classic']);
  await group.getByRole('button', { name: label }).click();
  await expect(group.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
}

test('Clear: same shapes as Liquid, lightly frosted glass (Phase 27), readable names; switching back restores Liquid', async ({ page }) => {
  await withoutWebGL2(page);
  await sample(page);
  await choose(page, 'Clear');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('clear');
  // the Liquid arrangement: menu circle on the left, Ask and Capture in one pill
  expect(await page.locator('.appbar button, .appbar a').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
  expect(await css(page, '.appbar-menu', 'border-radius')).toBe('50%');
  expect(await css(page, '.tabbar', 'border-radius')).toBe('999px');
  // the material: 64 % (52 % until Phase 11C), a lighter blur than Liquid (12 px; Liquid 16 px), bent at the rims
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) expect(await css(page, sel, 'background-color')).toBe(FROST.light);
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(12px\) saturate\(1\.6\) brightness\(1\)$/);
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
  // names: ink, no halo; the current one the same ink on the accent's pill
  const tab = page.locator('.tabbar .tab:not([aria-current])').first();
  expect(await tab.evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
  expect(await tab.evaluate((e) => getComputedStyle(e).textShadow)).toBe('none');
  expect(await tab.locator('svg').evaluate((e) => getComputedStyle(e).filter)).toBe('none');
  expect(await page.locator('.tabbar .tab[aria-current]').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
  expect(await css(page, '.tabbar .tab-lens', 'background-color')).toBe(LENS.light);
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  // the tabs still work
  await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByRole('heading', { name: 'Budget', level: 1 })).toBeVisible();

  await choose(page, 'Liquid');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBeUndefined();
  await expect.poll(() => css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.62)');
  expect(await css(page, '.tabbar .tab', 'text-shadow')).toBe('none');
});

test('Clear in dark: lightly frosted glass, the accent’s pill, bright names', async ({ page }) => {
  await withoutWebGL2(page);
  await sample(page, 'dark');
  await choose(page, 'Clear');
  expect(await css(page, '.tabbar', 'background-color')).toBe(FROST.dark);
  // owner: no glossy white line around the bar in dark; just a faint hairline
  expect(await page.locator('.tabbar').evaluate((e) => getComputedStyle(e, '::after').backgroundImage)).toBe('none');
  expect(await css(page, '.tabbar', 'border-top-color')).toBe('rgba(255, 255, 255, 0.14)');
  expect(await css(page, '.tabbar', 'box-shadow')).not.toMatch(/rgba\(0, 0, 0, 0\.[1-9]/);
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(12px\) saturate\(1\.6\) brightness\(0\.5\)$/);
  expect(await css(page, '.tabbar .tab-lens', 'background-color')).toBe(LENS.dark);
  const tab = page.locator('.tabbar .tab:not([aria-current])').first();
  expect(await tab.evaluate((e) => getComputedStyle(e).color)).toBe(DAY.dark.text);
  expect(await tab.evaluate((e) => getComputedStyle(e).textShadow)).toBe('none');
  expect(await page.locator('.tabbar .tab[aria-current]').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.dark.text);
  // the current icon matches its name
  expect(await page.locator('.tabbar .tab[aria-current] svg').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.dark.text);
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('Clear with more contrast: solid bars, like the other styles', async ({ page }) => {
  await sample(page);
  await choose(page, 'Clear');
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  for (const sel of ['.tabbar', '.appbar-menu', '.appbar-pill']) await expect.poll(() => css(page, sel, 'background-color')).toBe(DAY.light.surface); // once its colour transition ends
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});
