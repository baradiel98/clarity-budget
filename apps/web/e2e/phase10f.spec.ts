import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast, useLiquid, openDetails, DAY } from './helpers';

/**
 * Phase 10F checks, updated for Phase 10G (the owner's Moonsight look). The 10F "Tiles and Glass" look (pill buttons,
 * blue statement panel, tucked Upcoming stack) was superseded; each test checks the same subject with the new rules.
 * Values hand-written from the tokens and sample data (Fri, Nov 13, 2026):
 *   accent #2F57D9 = rgb(47, 87, 217); cards radius 20; controls 12; headline 64 px wide.
 *   Safe to Spend $2,421.42 (cents ".42" smaller). Upcoming: the soonest item first, Electricity on Wed, Nov 18
 *   (≈ −$91.40, estimated).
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
  expect(whole).toBe(72);
  expect(cents).toBeLessThan(whole);
  expect(cents).toBeGreaterThanOrEqual(13);
  await openDetails(page);
  await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
});

test('Home: section titles sit above their groups; the bank list and Next up are lists with dividers; the soonest item first', async ({ page }) => {
  await sample(page, 390);
  for (const id of ['h-up', 'h-budget', 'h-bank']) {
    const h = page.locator(`#${id}`);
    await expect(h).toBeVisible();
    expect(await h.evaluate((e) => !!e.closest('.g11') || !!e.closest('.tile') || !!e.closest('.card'))).toBe(false);
  }
  await expect(page.locator('.h11-accounts .h11-acct')).toHaveCount(3); // two bank accounts, one card
  await expect(page.locator('.h11-accounts .h11-acct').first()).toContainText('Everyday Checking');
  expect(await css(page, '.h11-accounts .h11-acct + .h11-acct', 'border-top-width')).toBe('1px');
  const first = page.getByTestId('upcoming').locator('.h11-check').first();
  await expect(first).toContainText('Electricity');
  await expect(first).toContainText('Estimated'); // shown in lower case beside the amount; the qualification stays on the row
  await expect(first.locator('.up-amount')).toHaveText('≈−$91.40');
  const second = page.getByTestId('upcoming').locator('.h11-check').nth(1);
  expect(await second.evaluate((e) => getComputedStyle(e).marginTop)).toBe('0px'); // a list
  expect(await second.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe('1px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('shape and colour (Phase 27): sections in 30 px panes of clear glass with a glinting edge (Phase 39), Safe to Spend on the sky; the main action is dark ink', async ({ page }) => {
  await sample(page);
  expect(await css(page, '.sidebar-add', 'border-radius')).toBe('22px');
  expect(await css(page, '.sidebar-add', 'background-color')).toBe(DAY.light.cta);
  expect(await css(page, '.sidebar-add', 'color')).toBe(DAY.light.ctaText); // white on #1C1930: 17:1
  expect(await css(page, '[data-testid="sts-group"]', 'border-radius')).toBe('0px');
  expect(await css(page, '[data-testid="sts-group"]', 'background-color')).toBe('rgba(0, 0, 0, 0)');
  expect(await css(page, '[data-testid="sts-group"]', 'box-shadow')).toBe('none');
  expect(await css(page, '[data-testid="sts-group"]', 'background-image')).toBe('none');
  for (const sel of ['.h11-accounts .g11', '[data-testid="home-budget"] .g11', '.upcoming-card .g11']) {
    expect([await css(page, sel, 'background-image'), await css(page, sel, 'border-radius')], sel).toEqual([DAY.light.glass, '30px']);
    // Phase 39 (owner: the thick lit panes "look matte"): a thin edge that glints top left and bottom right, and no wide white glow
    const shadow = await css(page, sel, 'box-shadow');
    expect(shadow, sel).toContain('rgb(255, 255, 255) 1.5px 1.5px 0.5px -0.5px inset');
    expect(shadow, sel).toMatch(/rgba\(28, 25, 48, 0\.4\) 0px 20px 36px -18px$/); // a soft shadow in the ink's colour
    const white = [...shadow.matchAll(/rgba?\(255, 255, 255(?:, [\d.]+)?\) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/g)];
    expect(white.length, sel).toBeGreaterThan(1);
    for (const w of white) expect(Number(w[3]), `${sel}: ${w[0]}`).toBeLessThanOrEqual(1);
    expect(await css(page, sel, 'border-image-source'), sel).toBe('none');
  }
  await go(page, '/budget');
  expect([await css(page, '.statement', 'background-image'), await css(page, '.statement', 'background-color')]).toEqual(['none', 'rgba(0, 0, 0, 0)']); // on the sky
  await expect(page.locator('.page-head h1')).toHaveText('Budget');
  expect(await css(page, '.page-head h1', 'font-size')).toBe('28px'); // Phase 17 page title
});

test('Phase 16c: the phone tab bar is a floating Liquid Glass dock (solid under more contrast), dialogs are opaque, labels ≥ 4.5:1', async ({ page }) => {
  await sample(page, 390);
  await useLiquid(page);
  expect(await css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(16px\) saturate\(/); // Phase 19d Liquid: rim refraction (Chromium) + a stronger blur
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.62)'); // Phase 19d: 62 % fill; ink names keep ≥ 4.5:1 (7.4:1 over the ink itself, checked below)
  expect(await css(page, '.tabbar', 'border-radius')).toBe('999px'); // a pill, like the iOS 26 App Store bar
  const tb = (await page.locator('.tabbar').boundingBox())!;
  expect([Math.round(tb.x), Math.round(tb.width), Math.round(tb.y + tb.height)]).toEqual([10, 370, 834]); // floats 10 px in from each side and the bottom
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.locator('.appbar').getByRole('button', { name: 'Add Transaction' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  await expect(dlg).toBeVisible();
  const d = await dlg.evaluate((e) => { const c = getComputedStyle(e.closest('.dialog') ?? e); return [c.backdropFilter, c.backgroundColor, c.borderTopLeftRadius]; });
  expect(d).toEqual(['none', DAY.light.surface, '30px']);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none'); // more contrast: solid, no glass
  expect(await css(page, '.tabbar', 'background-color')).toBe(DAY.light.surface);
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('dark mode: the same structure; the tab bar keeps its labels at 4.5:1', async ({ page }) => {
  await sample(page, 390, 'dark');
  await useLiquid(page);
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(12, 15, 21, 0.68)'); // clear glass, a 68 % veil of the Dim ground (Phase 17: #0C0F15)
  expect(await css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(16px\) saturate\(/); // Phase 19d Liquid: stronger blur, same veil
  expect(await page.locator('.tabbar .tab:not([aria-current])').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(235, 235, 235)'); // brighter labels pay for the clearer glass
  expect(await page.locator('.tabbar .tab[aria-current="page"]').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)'); // white on the lens: 4.7:1 over white content under the glass (the accent is on the icon)
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: 'dark', contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none'); // more contrast in dark: solid too
  expect(await css(page, '.tabbar', 'background-color')).toBe(DAY.dark.surface);
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: 'dark', contrast: 'no-preference' });
  expect(await css(page, '[data-testid="sts-group"]', 'background-image')).toBe('none');
  expect(await css(page, '[data-testid="sts-group"]', 'background-color')).toBe('rgba(0, 0, 0, 0)');
  expect(await css(page, '[data-testid="home-budget"] .g11', 'background-image')).toBe(DAY.dark.glass);
  expect(await css(page, '.h11-accounts .g11', 'background-image')).toBe(DAY.dark.glass);
});

test('phones, Liquid: Ask Clarity and Clarity Capture are 44 px and More 46 px in the top bar; wide screens keep the labelled buttons', async ({ page }) => {
  await sample(page, 390);
  await useLiquid(page);
  const bar = page.locator('.appbar');
  // Phase 19d (Liquid): More is the 46 px glass circle; Ask and Capture are 44 px buttons inside the 46 px pill
  for (const [name, size] of [['Ask Clarity', 44], ['Clarity Capture', 44], ['More', 46]] as const) {
    const b = bar.getByRole(name === 'More' ? 'button' : 'link', { name });
    await expect(b).toBeVisible();
    const r = (await b.boundingBox())!;
    expect(Math.round(r.width)).toBe(size);
    expect(Math.round(r.height)).toBe(size);
  }
  await expect(page.getByTestId('home-ask')).toBeHidden(); // not repeated on the page
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('home-ask')).toContainText('Ask Clarity');
  expect((await page.getByTestId('home-ask').boundingBox())!.width).toBeGreaterThan(100);
  await expect(bar).toBeHidden();
});
