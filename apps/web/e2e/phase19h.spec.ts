import { expect, test, type Page } from '@playwright/test';
import { withoutWebGL2, startOver } from './helpers';

/**
 * Phase 19h (owner: "use the same liquid glass you used for the bottom bar on the whole app where buttons or pills are
 * liquid"). On phones, the controls that were already glass take the bar's own material, so they follow the Bar style.
 * Checked as "the same computed values as the tab bar" (not copied numbers), with Reports' Period control as the sample:
 * the track equals the bar (fill, border, blur), the selected thumb equals the tab lens. Classic keeps the old solid track.
 * More contrast makes them solid like the bars. Phone width 390 × 844.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light', contrast: 'no-preference' | 'more' = 'no-preference') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme, contrast });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function choose(page: Page, label: 'Liquid' | 'Clear' | 'Classic') {
  await go(page, '/settings#preferences');
  const group = page.getByRole('group', { name: 'Bar style' });
  await group.getByRole('button', { name: label }).click();
  await expect(group.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
}
/** the Period control's track and thumb next to the tab bar and its lens */
async function compare(page: Page) {
  // the moving thumb is mounted a moment after the control
  await expect(page.getByRole('group', { name: 'Period' }).locator('xpath=ancestor-or-self::*[contains(@class,"segmented")][1]').locator('.seg-thumb')).toBeAttached();
  return read(page);
}
const read = (page: Page) => page.evaluate(() => {
  const cs = (s: string) => getComputedStyle(document.querySelector(s)!);
  const seg = document.querySelector('[role="group"][aria-label="Period"]')!.closest('.segmented')!;
  const t = getComputedStyle(seg), thumbEl = seg.querySelector('.seg-thumb');
  const bar = cs('.tabnav .tabbar'), lensEl = document.querySelector('.tabnav .tab-lens'); // Classic has no lens
  return {
    track: [t.backgroundColor, t.borderTopColor, t.backdropFilter.replace(/^url\([^)]*\)\s*/, ''), t.borderTopLeftRadius],
    bar: [bar.backgroundColor, bar.borderTopColor, bar.backdropFilter.replace(/^url\([^)]*\)\s*/, ''), '999px'],
    thumb: thumbEl ? getComputedStyle(thumbEl).backgroundColor : null, lens: lensEl ? getComputedStyle(lensEl).backgroundColor : null,
  };
});

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: Reports' Period control is the bar's glass in Clear and in Liquid; Classic keeps the solid track`, async ({ page }) => {
    await withoutWebGL2(page); // Phase 41: with WebGL2 the Clear bar is drawn and has no CSS material to compare with (clear-glass.spec.ts)
    await sample(page, scheme);
    for (const style of ['Clear', 'Liquid'] as const) {
      await choose(page, style);
      await go(page, '/reports');
      await expect(page.getByRole('group', { name: 'Period' })).toBeVisible();
      const c = await compare(page);
      expect(c.track, style).toEqual(c.bar);
      expect(c.thumb, style).toBe(c.lens);
    }
    // the two styles really differ, so the check above is not trivially true
    await choose(page, 'Clear'); await go(page, '/reports');
    const clear = await compare(page);
    await choose(page, 'Liquid'); await go(page, '/reports');
    const liquid = await compare(page);
    expect(clear.track[0]).not.toBe(liquid.track[0]);

    await choose(page, 'Classic');
    await go(page, '/reports');
    const c = await compare(page);
    expect(c.track[0]).not.toBe(clear.track[0]);
    expect(c.track[0]).not.toBe(liquid.track[0]);
    expect(c.track[2]).toBe('none'); // no blur in Classic
    expect(c.thumb).not.toBe(c.lens); // Classic's thumb is its own solid surface, not the bar lens
  });
}

test('more contrast: the controls are solid, like the bars', async ({ page }) => {
  await sample(page, 'light', 'more');
  await go(page, '/reports');
  await expect(page.getByRole('group', { name: 'Period' })).toBeVisible();
  const c = await compare(page);
  expect(c.track[0]).toBe(c.bar[0]); // both the solid surface
  expect(c.track[2]).toBe('none');
});
