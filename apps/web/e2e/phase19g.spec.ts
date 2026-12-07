import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 19g (owner: "Make Clear the default and build the drag bubble").
 * 1. A new budget starts in the Clear bar style (root data-bars="clear"; Settings shows Clear pressed).
 * 2. In Clear, dragging along the tab bar turns the lens into a bubble: larger (scale 1.28), almost clear
 *    (5 % white), a white rim with a violet top edge and a blue bottom edge, raised above the names. The tab under the
 *    bubble is magnified (scale 1.14). Letting go opens that tab and the lens returns to the resting pill.
 * 3. Liquid keeps its own drag lens (scale 1.08, no bubble, no magnified tab).
 * Expected values come from boardui.css's Phase 19g block and the Phase 16 drag rule. Phone width 390 × 844.
 */
async function sample(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const bar = (page: Page) => page.locator('.tabnav .tabbar');
const lensCss = (page: Page, prop: string) => bar(page).locator('.tab-lens').evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
/** horizontal distance between the lens's centre (as drawn, after scale) and the Budget tab's centre */
const lensOffset = (page: Page) => page.evaluate(() => {
  const c = (e: Element) => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; };
  return Math.abs(c(document.querySelector('.tabnav .tab-lens')!) - c(document.querySelector('.tabnav .tabbar a[href="/budget"]')!));
});
const tabScale = (page: Page, name: string) => bar(page).getByRole('link', { name }).evaluate((e) => getComputedStyle(e).scale);

/** press on Home, move past the 8 px drag threshold, then hold over Budget */
async function dragToBudget(page: Page) {
  const home = (await bar(page).getByRole('link', { name: 'Home' }).boundingBox())!;
  const budget = (await bar(page).getByRole('link', { name: 'Budget' }).boundingBox())!;
  const y = home.y + home.height / 2;
  await page.mouse.move(home.x + home.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(home.x + home.width / 2 + 20, y, { steps: 3 });
  await expect(bar(page)).toHaveClass(/dragging/);
  await page.mouse.move(budget.x + budget.width / 2, y, { steps: 8 });
}

test('Clear is the default bar style', async ({ page }) => {
  await sample(page);
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('clear');
  await go(page, '/settings');
  const group = page.getByRole('group', { name: 'Bar style' });
  await expect(group.getByRole('button')).toHaveText(['Liquid', 'Clear', 'Classic']);
  await expect(group.getByRole('button', { name: 'Clear' })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: 'Liquid' })).toHaveAttribute('aria-pressed', 'false');
  await expect(group.getByRole('button', { name: 'Classic' })).toHaveAttribute('aria-pressed', 'false');
});

test('Clear: dragging turns the lens into a bubble that magnifies the tab under it; letting go settles it', async ({ page }) => {
  await sample(page);
  // resting: the light Clear pill, no magnified tab
  expect(await lensCss(page, 'background-color')).toBe('rgba(30, 33, 45, 0.07)');
  expect(await tabScale(page, 'Home')).toBe('none');

  await dragToBudget(page);
  await expect.poll(() => lensCss(page, 'scale')).toBe('1.28');
  expect(await lensCss(page, 'background-color')).toBe('rgba(255, 255, 255, 0.05)');
  expect(await lensCss(page, 'background-image')).toBe('none');
  expect(await lensCss(page, 'z-index')).toBe('2');
  // the bubble grows in place, centred under the finger (held over Budget's centre), not pushed right by the scale
  expect(await lensOffset(page)).toBeLessThan(1);
  const rim = await lensCss(page, 'box-shadow');
  expect(rim).toContain('rgba(255, 255, 255, 0.55) 0px 0px 0px 1.5px inset');
  expect(rim).toContain('rgba(190, 130, 255, 0.6) 0px 2.5px 1.5px -1px inset');
  expect(rim).toContain('rgba(90, 170, 255, 0.6) 0px -2.5px 1.5px -1px inset');
  // exactly one tab is under the bubble, and it is Budget, magnified
  await expect(bar(page).locator('.tab[data-under-lens]')).toHaveCount(1);
  await expect(bar(page).getByRole('link', { name: 'Budget' })).toHaveAttribute('data-under-lens', '');
  await expect.poll(() => tabScale(page, 'Budget')).toBe('1.14');
  expect(await tabScale(page, 'Home')).toBe('none');

  await page.mouse.up();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(bar(page)).not.toHaveClass(/dragging/);
  await expect(bar(page).locator('.tab[data-under-lens]')).toHaveCount(0);
  await expect.poll(() => lensCss(page, 'scale')).toBe('none');
  expect(await lensCss(page, 'background-color')).toBe('rgba(30, 33, 45, 0.07)');
  expect(await tabScale(page, 'Budget')).toBe('none');
});

test('Liquid keeps its own drag lens: no bubble, no magnified tab', async ({ page }) => {
  await sample(page);
  await go(page, '/settings');
  const group = page.getByRole('group', { name: 'Bar style' });
  await group.getByRole('button', { name: 'Liquid' }).click();
  await expect(group.getByRole('button', { name: 'Liquid' })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBeUndefined();

  await dragToBudget(page);
  await expect.poll(() => lensCss(page, 'scale')).toBe('1.08');
  expect(await lensOffset(page)).toBeLessThan(1);
  expect(await lensCss(page, 'background-color')).not.toBe('rgba(255, 255, 255, 0.05)');
  expect(await tabScale(page, 'Budget')).toBe('none');
  await page.mouse.up();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
});
