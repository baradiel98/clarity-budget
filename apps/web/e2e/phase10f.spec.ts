import { expect, test, type Page } from '@playwright/test';
import { tabLabelWorstContrast } from './helpers';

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
  expect(whole).toBe(64);
  expect(cents).toBeLessThan(whole);
  expect(cents).toBeGreaterThanOrEqual(13);
  await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
});

test('Home: section titles sit above their groups; accounts and the bills checklist are lists with dividers; the soonest item first', async ({ page }) => {
  await sample(page, 390);
  for (const id of ['h-budget', 'h-up', 'h-accounts', 'h-recent']) { // Phase 11B (Budget First)
    const h = page.locator(`#${id}`);
    await expect(h).toBeVisible();
    expect(await h.evaluate((e) => !!e.closest('.g11') || !!e.closest('.tile') || !!e.closest('.card'))).toBe(false);
  }
  await expect(page.locator('.h11-accounts .h11-acct')).toHaveCount(2);
  await expect(page.locator('.h11-accounts .h11-acct').first()).toContainText('Everyday Checking');
  expect(await css(page, '.h11-accounts .h11-acct + .h11-acct', 'border-top-width')).toBe('1px');
  const first = page.getByTestId('upcoming').locator('.h11-check').first();
  await expect(first).toContainText('Electricity');
  await expect(first).toContainText('Estimated'); // the qualification stays on the row
  await expect(first.locator('.up-amount')).toHaveText('≈−$91.40');
  const second = page.getByTestId('upcoming').locator('.h11-check').nth(1);
  expect(await second.evaluate((e) => getComputedStyle(e).marginTop)).toBe('0px'); // a list
  expect(await second.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe('1px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('shape and colour (Phase 16): 10 px buttons, 12 px panels, headlines in white panels; the main action is the blue', async ({ page }) => {
  await sample(page);
  expect(await css(page, '.sidebar-add', 'border-radius')).toBe('10px'); // Phase 15 (owner-approved, BoardUI reference): 10 px corners, not capsules
  expect(await css(page, '.sidebar-add', 'background-color')).toBe('rgb(36, 87, 214)'); // Phase 11A #2457D6
  expect(await css(page, '.h11-accounts .g11', 'border-radius')).toBe('12px'); // Phase 16 (BoardUI): 12 px panels (were 18 px)
  expect(await css(page, '[data-testid="sts-group"]', 'border-radius')).toBe('12px');
  expect(await css(page, '[data-testid="sts-group"]', 'background-color')).toBe('rgb(255, 255, 255)'); // Phase 16: a white card (was the Phase 12C blue card)
  expect(await css(page, '[data-testid="home-budget"] .g11', 'background-color')).toBe('rgb(255, 255, 255)'); // the other groups stay white
  await go(page, '/budget');
  expect(await css(page, '.statement', 'background-color')).toBe('rgb(255, 255, 255)');
  await expect(page.locator('.page-head h1')).toHaveText('Budget');
  expect(await css(page, '.page-head h1', 'font-size')).toBe('24px'); // Phase 16: BoardUI title-1
});

test('Phase 16c: the phone tab bar is a floating Liquid Glass dock (solid under more contrast), dialogs are opaque white, labels ≥ 4.5:1', async ({ page }) => {
  await sample(page, 390);
  expect(await css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(6px\) saturate\(/); // glass: rim refraction (Chromium) + light blur
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(255, 255, 255, 0.86)'); // 86 % fill: over black it is rgb(219,219,219), labels still ≥ 4.5:1
  expect(await css(page, '.tabbar', 'border-radius')).toBe('999px'); // a pill, like the iOS 26 App Store bar
  const tb = (await page.locator('.tabbar').boundingBox())!;
  expect([Math.round(tb.x), Math.round(tb.width), Math.round(tb.y + tb.height)]).toEqual([10, 370, 834]); // floats 10 px in from each side and the bottom
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.getByRole('navigation', { name: 'Main (compact)' }).getByRole('button', { name: 'Add Transaction' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add Transaction' });
  await expect(dlg).toBeVisible();
  const d = await dlg.evaluate((e) => { const c = getComputedStyle(e.closest('.dialog') ?? e); return [c.backdropFilter, c.backgroundColor, c.borderTopLeftRadius]; });
  expect(d).toEqual(['none', 'rgb(255, 255, 255)', '16px']);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none'); // more contrast: solid, no glass
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgb(255, 255, 255)');
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
});

test('dark mode: the same structure; the tab bar keeps its labels at 4.5:1', async ({ page }) => {
  await sample(page, 390, 'dark');
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgba(18, 18, 18, 0.68)'); // Phase 16c: clear glass, a 68 % veil of the Dim ground #121212
  expect(await css(page, '.tabbar', 'backdrop-filter')).toMatch(/^url\("#liquid-glass-\d+"\) blur\(4px\) saturate\(/);
  expect(await page.locator('.tabbar .tab:not([aria-current])').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(235, 235, 235)'); // brighter labels pay for the clearer glass
  expect(await page.locator('.tabbar .tab[aria-current="page"]').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)'); // white on the lens: 4.7:1 over white content under the glass (the accent is on the icon)
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: 'dark', contrast: 'more' });
  await expect.poll(() => css(page, '.tabbar', 'backdrop-filter')).toBe('none'); // more contrast in dark: solid too
  expect(await css(page, '.tabbar', 'background-color')).toBe('rgb(23, 23, 23)'); // the Dim surface #171717
  expect(await tabLabelWorstContrast(page)).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: 'dark', contrast: 'no-preference' });
  expect(await css(page, '[data-testid="sts-group"]', 'background-color')).toBe('rgb(23, 23, 23)'); // Phase 16: the Safe to Spend card is a surface like the rest
  expect(await css(page, '[data-testid="home-budget"] .g11', 'background-color')).toBe('rgb(23, 23, 23)'); // Phase 16 Dim surface #171717
  expect(await css(page, '.h11-accounts .g11', 'background-color')).toBe('rgb(23, 23, 23)');
});

test('phones: Ask Clarity, Clarity Capture and More are 44 px buttons in the top bar; wide screens keep the labelled buttons', async ({ page }) => {
  await sample(page, 390);
  const bar = page.locator('.appbar');
  for (const name of ['Ask Clarity', 'Clarity Capture', 'More']) {
    const b = bar.getByRole(name === 'More' ? 'button' : 'link', { name });
    await expect(b).toBeVisible();
    const r = (await b.boundingBox())!;
    expect(Math.round(r.width)).toBe(44);
    expect(Math.round(r.height)).toBe(44);
  }
  await expect(page.getByTestId('home-ask')).toBeHidden(); // not repeated on the page
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('home-ask')).toContainText('Ask Clarity');
  expect((await page.getByTestId('home-ask').boundingBox())!.width).toBeGreaterThan(100);
  await expect(bar).toBeHidden();
});
