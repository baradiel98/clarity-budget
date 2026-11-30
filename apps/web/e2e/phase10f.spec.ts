import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10F in Chromium (production build, sample data, Fri, Nov 13, 2026): "Tiles and Glass".
 * Presentation only; the figures are the engine's. Values hand-written from the tokens:
 *   statement #1F28C9 = rgb(31, 40, 201); ink #111216 = rgb(17, 18, 22); tiles radius 24; sheets 28; buttons pills.
 *   Safe to Spend $2,421.42 (cents ".42" shown smaller, the text unchanged for readers).
 *   Upcoming front card = the soonest item, Electricity on Wed, Nov 18 (≈ −$91.40, estimated).
 * The glass is a web approximation of Apple's Liquid Glass (backdrop blur), with a solid fallback for more contrast.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);

test('headline figures keep their exact text; the cents are smaller', async ({ page }) => {
  await sample(page);
  const sts = page.getByTestId('safe-to-spend');
  await expect(sts).toHaveText('$2,421.42');
  await expect(sts.locator('.cents')).toHaveText('.42');
  const [whole, cents] = [parseFloat(await css(page, '[data-testid="safe-to-spend"]', 'font-size')), parseFloat(await css(page, '[data-testid="safe-to-spend"] .cents', 'font-size'))];
  expect(whole).toBe(48);
  expect(cents).toBeLessThan(whole);
  expect(cents).toBeGreaterThanOrEqual(13);
  await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
});

test('Home: section titles sit above their tiles; accounts are tiles; Upcoming is a stack with the soonest item in front', async ({ page }) => {
  await sample(page, 390);
  for (const id of ['h-accounts', 'h-next', 'h-up', 'h-recent']) {
    const h = page.locator(`#${id}`);
    await expect(h).toBeVisible();
    expect(await h.evaluate((e) => !!e.closest('.tile') || !!e.closest('.card'))).toBe(false);
  }
  await expect(page.locator('.balance-card .acct-tile')).toHaveCount(2);
  await expect(page.locator('.balance-card .acct-tile').first()).toContainText('Everyday Checking');
  const front = page.getByTestId('upcoming').locator('.up-card').first();
  await expect(front).toHaveClass(/front/);
  await expect(front).toContainText('Electricity');
  await expect(front).toContainText('Estimated'); // the qualification stays on the front card
  await expect(front.locator('.up-amount')).toHaveText('≈−$91.40');
  expect(await css(page, '.up-card:nth-child(2)', 'margin-top')).toBe('-18px'); // tucked under the front card
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('shape and colour: pills for buttons, 24 px tiles, 28 px statement; the main action is ink', async ({ page }) => {
  await sample(page);
  expect(await css(page, '.sidebar-add', 'border-radius')).toBe('999px');
  expect(await css(page, '.sidebar-add', 'background-color')).toBe('rgb(17, 18, 22)');
  expect(await css(page, '.balance-card .tile', 'border-radius')).toBe('24px');
  expect(await css(page, '.overview > .sts', 'border-radius')).toBe('28px');
  expect(await css(page, '.overview > .sts', 'background-color')).toBe('rgb(31, 40, 201)');
  await go(page, '/budget');
  expect(await css(page, '.statement', 'background-color')).toBe('rgb(31, 40, 201)');
  await expect(page.locator('.page-head h1')).toHaveText('Budget');
  expect(await css(page, '.page-head h1', 'font-size')).toBe('34px');
});

test('glass: the phone tab bar, dialogs and segmented controls are blurred glass; more contrast makes them solid', async ({ page }) => {
  await sample(page, 390);
  expect(await css(page, '.tabbar', 'backdrop-filter')).toContain('blur(22px)');
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.9)'); // labels stay readable (Phase 3C finding 9)
  expect(await css(page, '.segmented', 'backdrop-filter')).toContain('blur(22px)');
  await page.getByRole('button', { name: 'Add Transaction' }).first().click();
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  await expect(dlg).toBeVisible();
  expect(await dlg.evaluate((e) => getComputedStyle(e.closest('.dialog') ?? e).backdropFilter)).toContain('blur(22px)');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none');
  expect(await css(page, '.segmented', 'background-color')).toBe('rgb(255, 255, 255)');
});

test('dark mode: the same structure; the tab bar stays 90 % opaque', async ({ page }) => {
  await sample(page, 390, 'dark');
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(30, 30, 36, 0.9)');
  expect(await css(page, '.overview > .sts', 'background-color')).toBe('rgb(42, 51, 199)'); // #2A33C7
  expect(await css(page, '.balance-card .tile', 'background-color')).toBe('rgb(26, 26, 31)'); // #1A1A1F
});

test('phones: Ask Clarity and Clarity Capture are round glass buttons that keep their names', async ({ page }) => {
  await sample(page, 390);
  for (const [id, name] of [['home-ask', 'Ask Clarity'], ['capture-launch', 'Clarity Capture']] as const) {
    const b = page.getByTestId(id);
    await expect(b).toHaveAccessibleName(name);
    const r = (await b.boundingBox())!;
    expect(Math.round(r.width)).toBe(44);
    expect(Math.round(r.height)).toBe(44);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('home-ask')).toContainText('Ask Clarity');
  expect((await page.getByTestId('home-ask').boundingBox())!.width).toBeGreaterThan(100); // a labelled pill on wide screens
});
