import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, hash = '') => {
  await page.goto('/' + hash);
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
};
const spot = async (page: Page) => { const r = (await page.locator('.gtb').boundingBox())!; return { r, y: r.y + r.height / 2, x: (i: number) => r.x + 8 + 86 * (i + 0.5) }; };
/** The middle of the pill or lens, from the bar's left side. */
const pillAt = (page: Page) => page.locator('.gtb-window').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41 + (el as HTMLElement).offsetWidth / 2);
const middle = (i: number) => 8 + 86 * (i + 0.5);
const chosen = (page: Page) => page.getByRole('tab', { selected: true });
/** Whether anything is drawn on the lens's canvas, read in the frame it was drawn in. */
const lensInk = (page: Page) => page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const c = document.querySelector<HTMLCanvasElement>('.gtb-lens canvas'); if (!c) return done(-1);
  const o = document.createElement('canvas'); o.width = 90; o.height = 32; const x = o.getContext('2d')!; x.drawImage(c, 0, 0, 90, 32);
  done(x.getImageData(0, 0, 90, 32).data.filter((v, i) => i % 4 === 3 && v > 200).length);
}))));

test('a tap slides the pill over and raises no lens', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.mouse.click(s.x(2), s.y);
  await expect(chosen(page)).toHaveText('Reports');
  expect(await lensInk(page)).toBe(0);
  await expect.poll(() => pillAt(page)).toBeCloseTo(middle(2), 0);
});

test('holding raises the lens where the finger is, also on the selected tab, and letting go sinks it', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  for (const tab of [0, 1]) {
    await page.mouse.move(s.x(tab), s.y); await page.mouse.down();
    await expect.poll(() => lensInk(page)).toBeGreaterThan(300);
    await expect.poll(() => pillAt(page)).toBeCloseTo(middle(tab), 0);
    await expect(chosen(page)).toHaveText('Home'); // nothing is chosen before the finger is lifted
    await page.mouse.up();
    await expect.poll(() => lensInk(page)).toBe(0);
  }
  await expect(chosen(page)).toHaveText('Budget');
});

test('the very first press raises the lens step by step, without a pause', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.evaluate(() => { const seen: number[] = [], el = document.querySelector('.gtb-pill')!; (window as never as { seen: number[] }).seen = seen; const look = () => { seen.push(Number(getComputedStyle(el).opacity)); requestAnimationFrame(look); }; look(); });
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  const seen = await page.evaluate(() => (window as never as { seen: number[] }).seen), up = seen.slice(0, seen.indexOf(Math.min(...seen)) + 1);
  expect(up.filter((v) => v > 0.03 && v < 0.97).length).toBeGreaterThanOrEqual(3);
});

test('dragging moves the lens exactly as far as the finger, and rests between two tabs', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.mouse.move(s.x(0) + 12, s.y); await page.mouse.down(); await page.waitForTimeout(700);
  const from = await pillAt(page);
  for (const by of [7, 25, 43, 90, 131, 60, 43]) {
    await page.mouse.move(s.x(0) + 12 + by, s.y);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await pillAt(page) - from).toBeCloseTo(by, 1);
  }
  await page.waitForTimeout(400);
  expect(await pillAt(page) - from).toBeCloseTo(43, 1); // it does not snap while held
  await page.mouse.move(s.x(1) + 20, s.y); await page.mouse.up();
  await expect(chosen(page)).toHaveText('Budget');
  await expect.poll(() => pillAt(page)).toBeCloseTo(middle(1), 0);
});

test('past the ends the lens holds back, and letting go far outside still lands on the last tab', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(300);
  await page.mouse.move(s.x(2) + 300, s.y + 200, { steps: 5 }); await page.waitForTimeout(100);
  const x = await pillAt(page);
  expect(x).toBeGreaterThan(middle(2)); expect(x).toBeLessThan(middle(2) + 14);
  await page.mouse.up();
  await expect(chosen(page)).toHaveText('Reports');
});

test('it can be caught in the middle of its way without a jump', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.evaluate(() => {
    const el = document.querySelector('.gtb-window')!, seen: number[] = []; (window as never as { seen: number[] }).seen = seen;
    const look = () => { seen.push(new DOMMatrix(getComputedStyle(el).transform).m41); requestAnimationFrame(look); }; look();
  });
  await page.mouse.click(s.x(2), s.y); await page.waitForTimeout(70);
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(260); await page.mouse.up(); await page.waitForTimeout(60);
  await page.mouse.click(s.x(1), s.y);
  await expect(chosen(page)).toHaveText('Budget');
  await expect.poll(() => pillAt(page)).toBeCloseTo(middle(1), 0);
  const seen = await page.evaluate(() => (window as never as { seen: number[] }).seen);
  expect(Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i]!)))).toBeLessThan(75); // the way is 172
});

test('the keyboard: one stop, arrows move the choice, and the ring shows', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'List' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tab', { name: 'Home' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Budget' })).toBeFocused(); await expect(chosen(page)).toHaveText('Budget');
  await page.keyboard.press('End'); await expect(chosen(page)).toHaveText('Reports');
  await page.keyboard.press('ArrowRight'); await expect(chosen(page)).toHaveText('Home');
  expect(await page.getByRole('tab', { name: 'Home' }).evaluate((el) => getComputedStyle(el, '::after').boxShadow)).toContain('rgb(255, 255, 255)');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tab').and(page.locator(':focus'))).toHaveCount(0);
});

test('with less motion the lens never rises and a tap still works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const s = await spot(page);
  await page.mouse.move(s.x(1), s.y); await page.mouse.down(); await page.waitForTimeout(400);
  expect(await lensInk(page)).toBe(-1); // there is no canvas at all
  expect(await pillAt(page)).toBeCloseTo(middle(0), 0);
  await page.mouse.up();
  await expect(chosen(page)).toHaveText('Budget');
  expect(await pillAt(page)).toBeCloseTo(middle(1), 0);
});

test('with less transparency the bar is solid, without blur or lens', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await open(page);
  expect(await page.locator('.gtb-glass').evaluate((el) => { const c = getComputedStyle(el); return [c.backdropFilter, c.backgroundColor]; })).toEqual(['none', 'rgb(30, 39, 49)']);
  await expect(page.locator('.gtb-lens canvas')).toHaveCount(0);
  const s = await spot(page); await page.mouse.click(s.x(2), s.y); await expect(chosen(page)).toHaveText('Reports');
});

test('without WebGL2 the bar stays frosted, and holding and dragging still work', async ({ page }) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind === 'webgl2' ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest); } as typeof get; });
  await open(page);
  await expect(page.locator('.gtb-lens canvas')).toHaveCount(0);
  const s = await spot(page);
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(500);
  expect(await page.locator('.gtb-window').evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(62);
  expect(await page.locator('.gtb-window').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(24, 34, 44)'); // nothing shows through, so no name is seen twice
  await page.mouse.move(s.x(2), s.y, { steps: 6 }); await page.mouse.up();
  await expect(chosen(page)).toHaveText('Reports');
});

for (const width of [360, 390, 440]) test(`names are whole and every target is at least 44 px at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await open(page, '#list');
  const found = await page.evaluate(() => ({
    over: document.documentElement.scrollWidth - innerWidth,
    bar: document.querySelector('.gtb')!.getBoundingClientRect().toJSON(),
    names: [...document.querySelectorAll('.gtb-tab .gtb-name')].map((e) => { const t = e.closest('.gtb-tab')!.getBoundingClientRect(), r = e.getBoundingClientRect(); return { lines: r.height, room: Math.min(r.left - t.left, t.right - r.right), cut: e.scrollWidth - (e as HTMLElement).offsetWidth }; }),
    small: [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length,
  }));
  expect(found.over).toBe(0); expect(found.small).toBe(0);
  expect(found.bar.left).toBeGreaterThanOrEqual(20); expect(Math.abs(found.bar.left + found.bar.width / 2 - width / 2)).toBeLessThanOrEqual(0.5);
  for (const n of found.names) { expect(n.lines).toBe(12); expect(n.room).toBeGreaterThan(8); expect(n.cut).toBeLessThanOrEqual(0); }
});

test('touch: hold, drag and let go chooses the tab under the lens and does not scroll the list', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: 'http://localhost:4175' }), page = await context.newPage();
  await open(page, '#list');
  const s = await spot(page), cdp = await context.newCDPSession(page), touch = (type: string, x?: number, y = s.y) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y }] });
  await touch('touchStart', s.x(0)); await page.waitForTimeout(300);
  for (let i = 1; i <= 10; i++) await touch('touchMove', s.x(0) + 17.2 * i, s.y - 4 * i);
  await touch('touchEnd');
  await expect(chosen(page)).toHaveText('Reports');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await touch('touchStart', s.x(1)); await touch('touchEnd');
  await expect(chosen(page)).toHaveText('Budget');
  await context.close();
});
