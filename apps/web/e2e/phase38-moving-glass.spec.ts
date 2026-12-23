import { expect, test, type Page } from '@playwright/test';
import { faceContrast, section } from './helpers';

/**
 * Phase 38 (owner: "take the idea and make it look really nicely on our UI"; the bottom bar "could also have this feel"):
 * glass that moves with a highlight, the Liquid Glass kit's glass on the main buttons, switches and check marks.
 */
const refused = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { refused: string[] };
  w.refused = [];
  document.addEventListener('securitypolicyviolation', (e) => w.refused.push(`${e.violatedDirective} ${e.blockedURI}`));
});
const refusals = (page: Page) => page.evaluate(() => (window as unknown as { refused: string[] }).refused);
/** The kit's glass is not started where WebGL is drawn without a graphics chip, as in this browser: say that there is one. */
const graphicsChip = (page: Page) => page.addInitScript(() => {
  const real = WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, k: number) { return k === 0x9246 || k === this.RENDERER ? 'A graphics chip' : real.call(this, k); };
});
async function sample(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(600); // the bar has read its own colours
}
/** Notes every frame in which `control` is drawn by its glass. */
const watch = (page: Page, control: string) => page.evaluate((sel) => {
  const w = window as unknown as { glass: number };
  w.glass = 0;
  const el = document.querySelector(sel)!;
  const look = () => { if (el.hasAttribute('data-glass-lens')) w.glass++; requestAnimationFrame(look); };
  requestAnimationFrame(look);
}, control);
const seen = (page: Page) => page.evaluate(() => (window as unknown as { glass: number }).glass);
/** At rest: the page's own text, and nothing left in the glass's picture. */
const atRest = (page: Page, control: string) => page.locator(control).first().evaluate((el) => {
  const c = el.querySelector<HTMLCanvasElement>('.lens-glass')!;
  const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  return !el.hasAttribute('data-glass-lens') && px.every((v) => v === 0) && [...el.querySelectorAll('.tab, button')].every((t) => getComputedStyle(t).opacity === '1');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the bar: the pill turns to glass while it moves to the tab pressed, and leaves nothing behind', async ({ page }) => {
    await refused(page);
    await sample(page);
    await watch(page, '.tabbar');
    await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
    await expect.poll(() => seen(page)).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await expect.poll(() => atRest(page, '.tabbar')).toBe(true);
    expect(await refusals(page)).toEqual([]);
  });

  test('Reduce Motion: the pill is simply on the new tab, with no glass', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sample(page);
    await watch(page, '.tabbar');
    await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(await seen(page)).toBe(0);
  });

  test('without a graphics chip the kit’s glass is never started: no frozen page, and the button keeps its look', async ({ page }) => {
    const kit: string[] = [];
    page.on('request', (r) => { if (r.url().includes('glass-layer')) kit.push(r.url()); });
    await sample(page);
    await page.waitForTimeout(2500);
    expect(kit).toEqual([]);
    await expect(page.locator('[data-glass-ready]')).toHaveCount(0);
    expect(await page.locator('.appbar-add').evaluate((b) => getComputedStyle(b).backgroundImage)).toContain('gradient');
  });

  test('more contrast: no moving glass and no glass face on the buttons', async ({ page }) => {
    await graphicsChip(page);
    await page.emulateMedia({ contrast: 'more' });
    await sample(page);
    await watch(page, '.tabbar');
    await page.locator('.tabbar').getByRole('link', { name: 'Budget' }).click();
    await page.waitForTimeout(700);
    expect(await seen(page)).toBe(0);
    await expect(page.locator('[data-glass-ready]')).toHaveCount(0);
  });

  test('a switch between options: glass while it moves; the choice is made at once', async ({ page }) => {
    await sample(page);
    await page.getByRole('button', { name: 'Add Transaction' }).click();
    const kinds = page.getByRole('dialog').locator('.segmented').first();
    await expect(kinds).toBeVisible();
    // Expense has its own short form on phones; the other three share one, where the control stays
    await kinds.getByRole('button', { name: 'Refund' }).click();
    await expect(kinds.getByRole('button', { name: 'Refund' })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(700);
    await watch(page, '[role=dialog] .segmented');
    await kinds.getByRole('button', { name: 'Income' }).click();
    await expect(kinds.getByRole('button', { name: 'Income' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => seen(page)).toBeGreaterThan(0);
    await expect.poll(() => atRest(page, '[role=dialog] .segmented')).toBe(true);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`main buttons have the kit’s glass face, still read and still work (${scheme})`, async ({ page }) => {
    test.slow(); // drawn without a graphics chip here, the first glass takes seconds
    await refused(page);
    await graphicsChip(page);
    await page.emulateMedia({ colorScheme: scheme });
    await sample(page);
    const add = page.locator('.sidebar-add');
    await expect.poll(() => add.evaluate((b) => b.hasAttribute('data-glass-ready')), { timeout: 20_000 }).toBe(true);
    // the glass is drawn in the button's own colour, which its text is made for
    const [face, text] = await add.evaluate((b) => {
      const c = b.querySelector('canvas')!, flat = document.createElement('canvas');
      flat.width = flat.height = 1;
      const x = flat.getContext('2d')!;
      x.drawImage(c, c.width * 0.45, c.height * 0.45, c.width * 0.1, c.height * 0.1, 0, 0, 1, 1);
      const [r, g, bl] = x.getImageData(0, 0, 1, 1).data;
      return [`rgb(${r}, ${g}, ${bl})`, getComputedStyle(b).color];
    });
    expect(faceContrast(face!, text!)).toBeGreaterThanOrEqual(4.5);
    await add.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await refusals(page)).toEqual([]);
  });

  test(`on/off switches: a checkbox to the keyboard and to assistive technology, and its state can be seen (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await sample(page);
    await page.locator('.sidebar').getByRole('link', { name: 'Settings' }).click();
    await section(page, 'Accounts');
    await page.getByRole('button', { name: 'Add account' }).click();
    const sw = page.getByRole('checkbox', { name: /Count toward available cash/ });
    await expect(sw).toBeChecked();
    const look = () => sw.evaluate((e) => ({ track: getComputedStyle(e).backgroundColor, knob: getComputedStyle(e, '::before').backgroundColor, x: new DOMMatrix(getComputedStyle(e, '::before').transform).e, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height }));
    const on = await look();
    expect(faceContrast(on.track, on.knob)).toBeGreaterThanOrEqual(3);
    expect(on.w).toBeGreaterThanOrEqual(44);
    expect(on.h).toBeGreaterThanOrEqual(24);
    await sw.focus();
    await page.keyboard.press('Space');
    await expect(sw).not.toBeChecked();
    await expect.poll(async () => (await look()).x).toBe(0);
    expect(on.x).toBeGreaterThan(10);
  });

  test(`check marks can be seen on their box (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await sample(page);
    await page.locator('.sidebar').getByRole('link', { name: 'Transactions' }).click();
    const box = page.locator('.main table input[type=checkbox]').nth(1);
    await box.check();
    await page.waitForTimeout(300);
    const { face, mark, shown } = await box.evaluate((e) => ({ face: getComputedStyle(e).backgroundImage + getComputedStyle(e).backgroundColor, mark: getComputedStyle(e, '::before').backgroundColor, shown: getComputedStyle(e, '::before').opacity }));
    expect(shown).toBe('1');
    for (const stop of face.match(/rgba?\([^)]+\)/g)!.filter((c) => !/, 0\)$/.test(c))) expect(faceContrast(stop, mark)).toBeGreaterThanOrEqual(3);
  });
}

test('main buttons take a newly chosen colour at once, also when the kit’s glass draws them', async ({ page }) => {
  test.slow();
  await graphicsChip(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await sample(page);
  const add = page.locator('.sidebar-add');
  await expect.poll(() => add.evaluate((b) => b.hasAttribute('data-glass-ready')), { timeout: 20_000 }).toBe(true);
  await page.locator('.sidebar').getByRole('link', { name: 'Settings' }).click();
  await section(page, 'Preferences');
  /** How far the drawn face is from the look's own button colour (the largest of red, green and blue). */
  const off = () => add.evaluate((b) => {
    const c = b.querySelector('canvas')!, flat = document.createElement('canvas');
    flat.width = flat.height = 1;
    const x = flat.getContext('2d', { willReadFrequently: true })!;
    const px = () => [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
    x.drawImage(c, c.width * 0.45, c.height * 0.45, c.width * 0.1, c.height * 0.1, 0, 0, 1, 1);
    const drawn = px();
    x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--cta');
    x.fillRect(0, 0, 1, 1);
    return Math.max(...px().map((v, i) => Math.abs(v - drawn[i]!)));
  });
  for (const look of ['Clear sky', 'Lagoon', 'Blurple', 'Daybreak']) {
    await page.locator('.looks').getByText(look, { exact: true }).click(); // the pointer stays there, away from the button
    await expect.poll(off, { message: look }).toBeLessThanOrEqual(14);
  }
});

test('the kit’s demonstration page is not part of the app that is published', async ({ request }) => {
  expect(await (await request.get('/glass.html')).text()).not.toContain('glass-demo');
  expect(await (await request.get('/glass.html')).text()).not.toContain('Liquid Glass kit');
});

test('the tabs’ own icons: five different ones, in the bottom bar and beside the same names in the sidebar', async ({ page }) => {
  await sample(page);
  const drawn = (sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => ({ name: e.getAttribute('data-nav-icon'), hidden: e.getAttribute('aria-hidden'), d: [...e.querySelectorAll('path')].map((q) => q.getAttribute('d')).join(' ') })));
  const side = await drawn('.sidebar svg[data-nav-icon]');
  expect(side.map((i) => i.name)).toEqual(['home', 'transactions', 'budget', 'planning', 'reports']);
  await page.setViewportSize({ width: 390, height: 844 });
  const bar = await drawn('.tabbar svg');
  expect(bar).toEqual(side);
  expect(new Set(bar.map((i) => i.d)).size).toBe(5);
  expect(bar.every((i) => i.hidden === 'true')).toBe(true); // the tab's name says it
});
