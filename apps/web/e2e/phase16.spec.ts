import { expect, test, type Page } from '@playwright/test';
import { useLiquid, DAY, openFullForm, startOver } from './helpers';

/**
 * Phase 16 (owner-approved): BoardUI's look (src/styles/boardui.css) and Animate UI motion pieces.
 * Hand-checked values (Phase 17 tokens): ground #F5F7FB, Safe to Spend white (Phase 24);
 * Dim ground #0C0F15 = rgb(12, 15, 21); Dim surface #141922. Sample data on Nov 13: Safe to Spend $2,421.42; minus a $43.21 expense = $2,378.21.
 */
async function sample(page: Page, opts: { scheme?: 'light' | 'dark'; motion?: 'reduce' | 'no-preference'; width?: number } = {}) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: opts.motion ?? 'reduce', colorScheme: opts.scheme ?? 'light' });
  await page.setViewportSize({ width: opts.width ?? 1440, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
async function go(page: Page, path: string) {
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
}
async function addExpense(page: Page, amount: string, merchant: string) {
  await openFullForm(page);
  await page.getByLabel('Amount').fill(amount);
  await page.getByPlaceholder('Where did you spend?').fill(merchant);
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
}

test('the sky, Safe to Spend on it and the type (light), and the night sky (dark)', async ({ page }) => {
  await sample(page);
  const look = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const hero = document.querySelector('.h12-hero')!;
    const h = getComputedStyle(hero);
    return { bg: body.backgroundColor, font: body.fontFamily, heroBg: h.backgroundColor, heroImg: h.backgroundImage, heroBorder: h.borderTopWidth, heroRadius: h.borderTopLeftRadius };
  });
  expect(look.bg).toBe(DAY.light.bg);
  expect(look.font.startsWith('"Inter Variable"')).toBe(true);
  expect([look.heroBg, look.heroImg]).toEqual(['rgba(0, 0, 0, 0)', 'none']);
  expect(look.heroBorder).toBe('0px');
  expect(look.heroRadius).toBe('0px');
  const fig = await page.getByTestId('safe-to-spend').evaluate((e) => getComputedStyle(e).color);
  expect(fig).toBe(DAY.light.text);

  expect(await page.getByTestId('home-afford').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])).toEqual([DAY.light.ctaText, DAY.light.cta]); // white on #1C1930: 17:1

  const dark = await page.context().newPage();
  await sample(dark, { scheme: 'dark' });
  expect(await dark.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(DAY.dark.bg);
  // at night the button is white with dark text
  expect(await dark.getByTestId('home-afford').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])).toEqual([DAY.dark.ctaText, DAY.dark.cta]);
});

test('no console errors (CSP) and no nested buttons from the Animate UI pieces', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await sample(page, { motion: 'no-preference' });
  await go(page, '/planning');
  await expect(page.getByTestId('forecast-about-toggle')).toBeVisible();
  await go(page, '/budget');
  await expect(page.getByTestId('ring-tab-spent')).toHaveCount(1);
  expect(await page.locator('button button').count()).toBe(0);
  await openFullForm(page);
  await expect(page.locator('[role=dialog]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('Budget tabs: the highlight sits under the chosen tab and follows it; tabs are sentence case', async ({ page }) => {
  await sample(page);
  await go(page, '/budget');
  const spent = page.getByTestId('ring-tab-spent');
  await expect(spent).toHaveAttribute('aria-selected', 'true');
  expect(await spent.evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
  const bar = page.locator('.utabs .utab-bar');
  await expect(bar).toHaveCount(1);
  // both read in the same frame: the page may still be sliding in
  expect(await page.evaluate(() => {
    const [b, t] = ['.utabs .utab-bar', '[data-testid="ring-tab-spent"]'].map((q) => document.querySelector(q)!.getBoundingClientRect());
    return [b!.x - t!.x, b!.y - t!.y, b!.width - t!.width, b!.height - t!.height];
  })).toEqual([0, 0, 0, 0]);
  await page.getByTestId('ring-tab-left').click();
  await expect(page.getByTestId('ring-tab-left')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(async () => (await bar.boundingBox())?.x).toBe((await page.getByTestId('ring-tab-left').boundingBox())?.x);
});

test('segmented control: one moving thumb behind the pressed option', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  const seg = page.locator('.segmented').first();
  await expect(seg.locator('.seg-thumb')).toHaveCount(1);
  const second = seg.locator('button').nth(1);
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await seg.locator('.seg-thumb').boundingBox())?.x).toBe((await second.boundingBox())?.x);
});

test('dialog: focus moves in, Escape closes; folds report their state', async ({ page }) => {
  await sample(page);
  await openFullForm(page);
  await expect(page.locator('[role=dialog]')).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
  const done = page.getByTestId('checklist-done-toggle');
  await expect(done).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('checklist-done')).toHaveCount(0);
  await done.click();
  await expect(done).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('checklist-done')).toBeVisible();
});

test('Safe to Spend rolls to a new value (exact for readers meanwhile) and settles to plain text', async ({ page }) => {
  await sample(page, { motion: 'no-preference' });
  await page.evaluate(() => {
    const w = window as unknown as { __roll: { sr: string; hidden: string | null }[] };
    w.__roll = [];
    new MutationObserver(() => {
      const r = document.querySelector('[data-testid="safe-to-spend"] [data-rolling]');
      if (r) w.__roll.push({ sr: r.querySelector('roll-text')?.textContent ?? '', hidden: r.querySelector('roll-digits')?.getAttribute('aria-hidden') ?? null });
    }).observe(document.body, { subtree: true, childList: true });
  });
  await addExpense(page, '43.21', 'Test shop');
  const sts = page.getByTestId('safe-to-spend');
  await expect(sts.locator('[data-rolling]')).toHaveCount(0, { timeout: 3000 });
  await expect(sts).toHaveText('$2,378.21');
  const seen = await page.evaluate(() => (window as unknown as { __roll: { sr: string; hidden: string | null }[] }).__roll);
  expect(seen.length).toBeGreaterThan(0); // it did roll
  // while rolling, the only readable value is the exact new one; the rolling digits are hidden from readers
  for (const s of seen) expect(s).toEqual({ sr: '$2,378.21', hidden: 'true' });
});

test('reduced motion: Safe to Spend changes at once, no roll', async ({ page }) => {
  await sample(page, { motion: 'reduce' });
  await page.evaluate(() => {
    const w = window as unknown as { __rolled: boolean };
    w.__rolled = false;
    new MutationObserver(() => { if (document.querySelector('[data-testid="safe-to-spend"] [data-rolling]')) w.__rolled = true; }).observe(document.body, { subtree: true, childList: true });
  });
  await addExpense(page, '43.21', 'Test shop');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,378.21');
  expect(await page.evaluate(() => (window as unknown as { __rolled: boolean }).__rolled)).toBe(false);
});

test('Liquid Glass refraction (Phase 16c): the bar and the top buttons bend the backdrop in Chromium through a baked displacement filter', async ({ page }) => {
  await sample(page, { width: 390 });
  await useLiquid(page);
  // refraction is attached on the next frame after layout (ResizeObserver → rAF): wait for it, then check the filter itself
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.tabbar')!).backdropFilter)).toMatch(/^url\("#liquid-glass-\d+"\)/);
  const f = await page.evaluate(() => {
    const id = /#([\w-]+)/.exec(getComputedStyle(document.querySelector('.tabbar')!).backdropFilter)?.[1];
    const filter = id ? document.getElementById(id) : null;
    const disp = filter?.querySelector('feDisplacementMap');
    return { inDefs: !!filter?.closest('.liquid-glass-defs'), map: filter?.querySelector('feImage')?.getAttribute('href')?.slice(0, 22),
      scale: Number(disp?.getAttribute('scale')), top: getComputedStyle(document.querySelector('.appbar-menu')!).backdropFilter };
  });
  expect(f.inDefs).toBe(true);
  expect(f.map).toBe('data:image/png;base64,'); // CSP allows data: images
  expect(f.scale).toBeGreaterThan(0);
  expect(f.top).toMatch(/^url\("#liquid-glass-\d+"\)/);
});

test('Liquid Glass refraction is Chromium-only: an iPhone (Safari) keeps the plain glass, nothing blank', async ({ browser }) => {
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined }));
  const page = await ctx.newPage();
  await sample(page, { width: 390 });
  await useLiquid(page);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.tabbar')!).backdropFilter)).toBe('blur(16px) saturate(1.9)'); // Phase 19d Liquid
  expect(await page.locator('.liquid-glass-defs filter').count()).toBe(0);
  await ctx.close();
});
