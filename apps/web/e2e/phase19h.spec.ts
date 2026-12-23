import { expect, test, type Page } from '@playwright/test';
import { DAY } from './helpers';

/**
 * Phase 36 (owner: "use the liquid glass based on that website to make my app look a lot better") supersedes Phase 19h, where the
 * controls in the page copied the phone bars. They now have that website's own switch: a white pebble in a groove, the
 * same whichever Bar style is chosen (Reports' Period control is the sample). More contrast makes them solid, with a line.
 * Phone width 390 × 844.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light', contrast: 'no-preference' | 'more' = 'no-preference') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme, contrast });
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
const period = async (page: Page) => {
  const seg = page.locator('.segmented').filter({ has: page.getByRole('group', { name: 'Period' }) }).or(page.locator('.segmented[aria-label="Period"]'));
  await expect(seg.locator('.seg-thumb')).toBeAttached(); // the moving thumb is mounted a moment after the control
  return seg.evaluate((e) => {
    const t = getComputedStyle(e), h = getComputedStyle(e.querySelector('.seg-thumb')!), on = getComputedStyle(e.querySelector('[aria-pressed="true"]')!), off = getComputedStyle(e.querySelector('[aria-pressed="false"]')!);
    return { track: t.backgroundColor, sunk: t.boxShadow.includes('inset'), blur: t.backdropFilter, round: t.borderTopLeftRadius, thumb: h.backgroundColor, face: h.backgroundImage, raised: /0px 5px 10px -5px/.test(h.boxShadow), on: on.color, off: off.color };
  });
};

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: Reports' Period control is a glass drop in a groove, the same in Clear, Liquid and Classic`, async ({ page }) => {
    await sample(page, scheme);
    const seen: unknown[] = [];
    for (const style of ['Clear', 'Liquid', 'Classic'] as const) {
      await choose(page, style);
      await go(page, '/reports');
      await expect(page.getByRole('group', { name: 'Period' })).toBeVisible();
      const c = await period(page);
      expect(c, style).toMatchObject({ sunk: true, raised: true, blur: 'none', round: '999px' });
      seen.push(c);
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    const c = await period(page);
    // Phase 39: a clear drop. Its text over every colour of the sky, at its brightest corner: design-system/test/looks.test.ts
    expect(c.face).toContain('gradient');
    expect(c.thumb).toBe('rgba(0, 0, 0, 0)');
    expect(c.on).toBe(DAY[scheme].text); // the colour that test measures
  });
}

test('more contrast: the controls are solid, with a line', async ({ page }) => {
  await sample(page, 'light', 'more');
  await go(page, '/reports');
  await expect(page.getByRole('group', { name: 'Period' })).toBeVisible();
  const c = await period(page);
  expect(c.track).toMatch(/^rgb\(/); // opaque
  expect(c.thumb).toMatch(/^rgb\(/);
  expect(c.thumb).not.toBe(c.track);
  expect(c.blur).toBe('none');
  expect(c.sunk).toBe(true); // the line that marks its edge
});
