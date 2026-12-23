import { expect, test, type Page } from '@playwright/test';
import { DAY, faceContrast } from './helpers';

/**
 * Phase 15 (owner-approved, BoardUI used as the reference): the primary button in Clarity's accent. Phase 23: flat, no gradient.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
  await expect(page.getByRole('button', { name: 'Add bill' })).toBeVisible(); // Planning's header: Add bill (primary), Planned expense (secondary)
}
const style = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const c = getComputedStyle(e); return { r: c.borderRadius, img: c.backgroundImage, bg: c.backgroundColor, fg: c.color, w: c.fontWeight, h: Math.round(e.getBoundingClientRect().height) }; });

test('primary button (Phase 36): round ends, a pebble of dark ink, white 500-weight text at least 4.5:1 on all of it, 46 px tall', async ({ page }) => {
  await sample(page);
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.r).toBe('26px');
  expect(faceContrast(s.img, s.fg)).toBeGreaterThanOrEqual(4.5);
  expect(s.bg).toBe(DAY.light.cta); // #1C1930; white on it 17:1
  expect(s.fg).toBe('rgb(255, 255, 255)');
  expect(s.w).toBe('500');
  expect(s.h).toBe(46); // the website's one height for a row of controls
  // secondary buttons share the corner (no capsule beside a rounded rectangle); icon buttons stay round
  expect((await style(page, '.plan-actions .btn-secondary')).r).toBe('26px');
});

test('primary button in dark mode is white with dark text', async ({ page }) => {
  await sample(page, 'dark');
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.bg).toBe(DAY.dark.cta);
  expect(s.fg).toBe(DAY.dark.ctaText); // #14122A
  expect(faceContrast(s.img, s.fg)).toBeGreaterThanOrEqual(4.5);
});

test('disabled primary: a grey fill with tertiary text, not faded ink', async ({ page }) => {
  await sample(page);
  await page.locator('.plan-actions .btn-primary').first().evaluate((e) => e.setAttribute('disabled', ''));
  await expect.poll(async () => (await style(page, '.plan-actions .btn-primary')).bg).not.toBe(DAY.light.cta);
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.img).not.toContain('rgb(28, 25, 48)'); // the grey fill, not the ink
  expect(s.fg).not.toBe('rgb(255, 255, 255)');
  expect(await page.locator('.plan-actions .btn-primary').first().evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
});
