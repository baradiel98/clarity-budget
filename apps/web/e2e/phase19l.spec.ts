import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 19l (owner: "in OLED you cannot see which one is chosen when you use Clear liquid glass"). On OLED the older
 * 68 % black veil outranked Clear's fill, so the bar was ≈ rgb(0) and the 72 % black pill vanished into it. Expected
 * values from boardui.css's Phase 19l block: on OLED + Clear the bar is a 36 % grey, rgba(120, 120, 128, 0.36)
 * (≈ rgb(43) over black), the pill stays 72 % black (≈ rgb(0) over black, so ≈ rgb(12) where it sits on the bar) with a
 * 10 % white edge. Dim keeps the 19j values (24 % grey); Liquid on OLED keeps its 68 % black veil.
 */
async function sample(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
async function pick(page: Page, group: 'Bar style' | 'Dark style', label: string) {
  await go(page, '/settings');
  await page.getByRole('group', { name: group }).getByRole('button', { name: label }).click();
  await expect(page.getByRole('group', { name: group }).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
}
const lens = '.tabbar .tab-lens';

test('OLED + Clear: a grey bar so the dark chosen-tab pill shows; Dim and Liquid unchanged', async ({ page }) => {
  await sample(page);
  await pick(page, 'Bar style', 'Clear');
  // Dim first: the 19j values stand
  await expect.poll(() => css(page, '.tabbar', 'background-color')).toBe('rgba(120, 120, 128, 0.24)');
  await pick(page, 'Dark style', 'OLED');
  await expect.poll(() => css(page, 'body', 'background-color')).toBe('rgb(0, 0, 0)');
  await expect.poll(() => css(page, '.tabbar', 'background-color')).toBe('rgba(120, 120, 128, 0.36)');
  expect(await css(page, lens, 'background-color')).toBe('rgba(0, 0, 0, 0.72)');
  expect(await css(page, lens, 'box-shadow')).toContain('rgba(255, 255, 255, 0.1) 0px 0px 0px 0.5px inset');
  // Liquid on OLED keeps its black veil (owner accepted it)
  await pick(page, 'Bar style', 'Liquid');
  await expect.poll(() => css(page, '.tabbar', 'background-color')).toBe('rgba(0, 0, 0, 0.68)');
});
