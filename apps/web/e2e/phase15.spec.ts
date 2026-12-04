import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 15 (owner-approved, BoardUI used as the reference): the primary button in Clarity's accent. Hand-checked:
 * the gradient's top is 90% #2457D6 + 10% white = rgb(57.9, 103.8, 218.1); white on it ≈ 5.0:1 (≥ 4.5 for 14 px text).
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

test('primary button: 10 px corners, an accent gradient, white 500-weight text, 36 px tall', async ({ page }) => {
  await sample(page);
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.r).toBe('10px');
  expect(s.img).toBe('linear-gradient(color(srgb 0.227059 0.407059 0.855294) 0%, rgb(36, 87, 214) 100%)');
  expect(s.bg).toBe('rgb(36, 87, 214)'); // the fallback is the brand blue
  expect(s.fg).toBe('rgb(255, 255, 255)');
  expect(s.w).toBe('500');
  expect(s.h).toBe(36);
  // secondary buttons share the corner (no capsule beside a rounded rectangle); icon buttons stay round
  expect((await style(page, '.plan-actions .btn-secondary')).r).toBe('10px');
});

test('primary button in dark mode keeps its own accent and dark text', async ({ page }) => {
  await sample(page, 'dark');
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.bg).toBe('rgb(138, 171, 255)'); // #8AABFF
  expect(s.fg).toBe('rgb(17, 18, 21)'); // #111215
  expect(s.img).toMatch(/^linear-gradient\(/);
});

test('disabled primary: a grey fill with tertiary text, not a faded blue', async ({ page }) => {
  await sample(page);
  await page.locator('.plan-actions .btn-primary').first().evaluate((e) => e.setAttribute('disabled', ''));
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.img).not.toContain('rgb(36, 87, 214)');
  expect(s.fg).not.toBe('rgb(255, 255, 255)');
  expect(await page.locator('.plan-actions .btn-primary').first().evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
});
