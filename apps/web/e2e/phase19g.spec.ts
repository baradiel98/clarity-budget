import { expect, test, type Page } from '@playwright/test';
import { LENS } from './helpers';

/**
 * Phase 19g (owner: "Make Clear the default and build the drag bubble").
 * 1. A new budget starts in the Clear bar style (root data-bars="clear"; Settings shows Clear pressed).
 * 2. In Clear, dragging along the tab bar grows the lens a little. Phase 19i (owner: "make it smoother and I don't want it
 *    to look glossy when moving it") replaced the 19g bubble (1.28, clear, white ring with coloured edges): the lens now
 *    keeps its resting fill and shadow (nothing glossy), grows to 1.12, and the tab under it to 1.06. With motion allowed
 *    it glides behind the finger (transform 140 ms) and grows and shrinks eased. Letting go opens that tab.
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

async function pickClear(page: Page) {
  await go(page, '/settings');
  await page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: 'Clear' })).toHaveAttribute('aria-pressed', 'true');
  await go(page, '/');
}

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

test('Clear is the default bar style (Phase 25b, owner); another choice sticks; starting over with nothing saved is Clear again', async ({ page }) => {
  await sample(page);
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('clear');
  await go(page, '/settings');
  const group = page.getByRole('group', { name: 'Bar style' });
  await expect(group.getByRole('button')).toHaveText(['Clear', 'Liquid', 'Classic']);
  await expect(group.getByRole('button', { name: 'Clear' })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: 'Liquid' })).toHaveAttribute('aria-pressed', 'false');
  await expect(group.getByRole('button', { name: 'Classic' })).toHaveAttribute('aria-pressed', 'false');
  await group.getByRole('button', { name: 'Classic' }).click();
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('classic');
  await go(page, '/budget');
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('classic');
  await sample(page); // a fresh budget: nothing stored
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe('clear');
});

test('Clear: dragging grows the lens a little, keeps it matte and magnifies the tab under it; letting go settles it', async ({ page }) => {
  await sample(page);
  await pickClear(page);
  // resting: the light Clear pill, no magnified tab
  expect(await lensCss(page, 'background-color')).toBe(LENS.light);
  expect(await tabScale(page, 'Home')).toBe('none');

  const rest = { bg: await lensCss(page, 'background-color'), image: await lensCss(page, 'background-image'), shadow: await lensCss(page, 'box-shadow') };
  await dragToBudget(page);
  await expect.poll(() => lensCss(page, 'scale')).toBe('1.12');
  // nothing glossy while moving: the same fill, no gradient, the same shadow as at rest
  expect(await lensCss(page, 'background-color')).toBe(rest.bg);
  expect(await lensCss(page, 'background-image')).toBe(rest.image);
  expect(await lensCss(page, 'box-shadow')).toBe(rest.shadow);
  expect(await lensCss(page, 'box-shadow')).not.toContain('rgba(255, 255, 255, 0.55)');
  // the lens grows in place, centred under the finger (held over Budget's centre), not pushed right by the scale
  expect(await lensOffset(page)).toBeLessThan(1);
  // exactly one tab is under the lens, and it is Budget, slightly magnified
  await expect(bar(page).locator('.tab[data-under-lens]')).toHaveCount(1);
  await expect(bar(page).getByRole('link', { name: 'Budget' })).toHaveAttribute('data-under-lens', '');
  await expect.poll(() => tabScale(page, 'Budget')).toBe('1.06');
  expect(await tabScale(page, 'Home')).toBe('none');

  await page.mouse.up();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(bar(page)).not.toHaveClass(/dragging/);
  await expect(bar(page).locator('.tab[data-under-lens]')).toHaveCount(0);
  await expect.poll(() => lensCss(page, 'scale')).toBe('none');
  expect(await tabScale(page, 'Budget')).toBe('none');
  // on Budget the bar's glass draws the lens (owner, 2026-12-23); on every other screen it is the pill it was
  await expect(bar(page).locator('canvas.glass-bar')).toHaveCount(1);
  expect(await lensCss(page, 'background-color')).toBe('rgba(0, 0, 0, 0)');
  await bar(page).getByRole('link', { name: 'Home' }).click();
  await expect.poll(() => lensCss(page, 'background-color')).toBe(LENS.light);
});

test('Liquid keeps its own drag lens: 1.08, no magnified tab', async ({ page }) => {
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

test('with motion allowed, the lens stays right under the finger and grows eased (Clear and Liquid; Phase 33, before: 140 ms behind it)', async ({ page }) => {
  await sample(page);
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  for (const style of ['Clear', 'Liquid'] as const) {
    await go(page, '/settings');
    await page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: style }).click();
    await go(page, '/');
    await page.waitForTimeout(500); // the tabs take 380 ms to reach their widths: aim at where Budget ends up
    await dragToBudget(page);
    const t = await bar(page).locator('.tab-lens').evaluate((e) => {
      const cs = getComputedStyle(e);
      const props = cs.transitionProperty.split(', '), durs = cs.transitionDuration.split(', ');
      return Object.fromEntries(props.map((p, i) => [p, durs[i]]));
    });
    expect(t, style).toEqual({ scale: '0.24s' }); // it grows eased; its place has no delay of its own
    await expect.poll(() => lensOffset(page), style).toBeLessThan(1);
    // once it is there, every further move has it under the finger by the next frames, not later
    const home = (await bar(page).getByRole('link', { name: 'Home' }).boundingBox())!, b = (await bar(page).getByRole('link', { name: 'Budget' }).boundingBox())!;
    await page.waitForTimeout(300); // the first glide (260 ms) is over
    for (const by of [-40, 30, 0]) {
      await page.mouse.move(b.x + b.width / 2 + by, home.y + home.height / 2);
      const off = await page.evaluate(async (x) => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const l = document.querySelector('.tabnav .tab-lens')!.getBoundingClientRect();
        return Math.abs(l.x + l.width / 2 - x);
      }, b.x + b.width / 2 + by);
      expect(off, `${style} ${by}`).toBeLessThan(1);
    }
    await page.mouse.up();
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  }
});

