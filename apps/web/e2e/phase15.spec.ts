import { expect, test, type Page } from '@playwright/test';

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

test('primary button (Phase 23): 14 px corners, the flat accent, white 500-weight text, 36 px tall', async ({ page }) => {
  await sample(page);
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.r).toBe('14px');
  expect(s.img).toBe('none');
  expect(s.bg).toBe('rgb(36, 87, 214)'); // #2457D6; white on it 6.2:1
  expect(s.fg).toBe('rgb(255, 255, 255)');
  expect(s.w).toBe('500');
  expect(s.h).toBe(36);
  // secondary buttons share the corner (no capsule beside a rounded rectangle); icon buttons stay round
  expect((await style(page, '.plan-actions .btn-secondary')).r).toBe('14px');
});

test('primary button in dark mode keeps its own accent and dark text', async ({ page }) => {
  await sample(page, 'dark');
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.bg).toBe('rgb(138, 171, 255)'); // #8AABFF
  expect(s.fg).toBe('rgb(17, 18, 21)'); // #111215
  expect(s.img).toBe('none');
});

test('disabled primary: a grey fill with tertiary text, not a faded blue', async ({ page }) => {
  await sample(page);
  await page.locator('.plan-actions .btn-primary').first().evaluate((e) => e.setAttribute('disabled', ''));
  const s = await style(page, '.plan-actions .btn-primary');
  expect(s.img).not.toContain('rgb(36, 87, 214)');
  expect(s.fg).not.toBe('rgb(255, 255, 255)');
  expect(await page.locator('.plan-actions .btn-primary').first().evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
});
