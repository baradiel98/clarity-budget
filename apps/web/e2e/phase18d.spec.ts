import { expect, test } from './test';
import { startOver } from './helpers';

/**
 * Phase 18d (owner, iPhone: the "Sample data" note "goes down but its mixed with the settings and capture" buttons).
 * On phones the note sits at the top of the page and scrolls away; the round top-bar buttons stay pinned; the two never
 * overlap. On desktop the note stays pinned.
 */
for (const scheme of ['light', 'dark'] as const) {
  test(`phones (${scheme}): the sample-data note scrolls away and never sits on the top-bar buttons`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    for (const w of [375, 440]) {
      await page.setViewportSize({ width: w, height: 900 });
      await startOver(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Explore sample data' }).click();
      const note = page.locator('.demo-banner');
      await expect(note).toContainText('Sample data. Nothing is saved.');
      await expect(note).toBeInViewport(); // labelled at the top of the page
      for (const y of [0, 20, 40, 80, 300, 800]) {
        await page.evaluate((y) => scrollTo(0, y), y);
        const hit = await page.evaluate(() => {
          const n = document.querySelector('.demo-banner')!.getBoundingClientRect();
          return [...document.querySelectorAll('.appbar .ibtn, .appbar button, .appbar a')].some((b) => {
            const r = b.getBoundingClientRect(), a = n;
            return a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom;
          });
        });
        expect(hit, `scrolled ${y}px at ${w}px`).toBe(false);
      }
      // the buttons stay pinned at the top; the note has gone up with the page
      await page.evaluate(() => scrollTo(0, 800));
      const [btn, n] = await page.evaluate(() => [document.querySelector('.appbar button, .appbar a')!.getBoundingClientRect().top, document.querySelector('.demo-banner')!.getBoundingClientRect().bottom]);
      expect(btn).toBeGreaterThanOrEqual(0);
      expect(btn).toBeLessThan(30);
      expect(n).toBeLessThanOrEqual(0);
    }
  });
}

test('desktop: the sample-data note stays pinned at the top', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click(); await expect(page.locator('.shell')).toBeVisible();
  await page.evaluate(() => scrollTo(0, 600));
  const top = await page.locator('.demo-banner').evaluate((e) => e.getBoundingClientRect().top);
  expect(Math.abs(top)).toBeLessThan(10);
});
