import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page, hash = '') => {
  await page.goto('/' + hash);
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
};
let wrong: string[] = [];
test.beforeEach(({ page }) => { wrong = []; page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); }); });
test.afterEach(() => { expect(wrong).toEqual([]); });
const spot = async (page: Page) => { const r = (await page.locator('.gtb').boundingBox())!; return { r, y: r.y + r.height / 2, x: (i: number) => r.x + 8 + 86 * (i + 0.5) }; };
/** The middle of the pill or lens, from the bar's left side. */
const pillAt = (page: Page) => page.locator('.gtb-window').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41 + (el as HTMLElement).offsetWidth / 2);
const middle = (i: number) => 8 + 86 * (i + 0.5);
/** The same once the bar has swollen by 5 % from its middle. */
const held = (i: number) => 137 + (middle(i) - 137) * 1.05;
const chosen = (page: Page) => page.getByRole('tab', { selected: true });
/** How much of the lens stands above the bar, read in the frame it was drawn in: none at rest. -1: there is no canvas. */
const lensInk = (page: Page) => page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const c = document.querySelector<HTMLCanvasElement>('.gtb-lens canvas'); if (!c) return done(-1);
  const k = c.width / 362, o = document.createElement('canvas'); o.width = 362; o.height = 1; const x = o.getContext('2d')!; x.drawImage(c, 0, 22 * k, c.width, k, 0, 0, 362, 1); // 362: the bar and 44 px on both sides; 26 px above it
  done(x.getImageData(0, 0, 362, 1).data.filter((v, i) => i % 4 === 3 && v > 200).length);
}))));
/** The colours on screen in a box of the bar, in px from its left top corner. */
const colours = async (page: Page, x: number, y: number, width: number, height: number) => {
  const r = (await page.locator('.gtb').boundingBox())!, png = await page.screenshot({ clip: { x: r.x + x, y: r.y + y, width, height } });
  return page.evaluate(async (data) => { const i = new Image(); i.src = `data:image/png;base64,${data}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const t = c.getContext('2d')!; t.drawImage(i, 0, 0); const d = t.getImageData(0, 0, c.width, c.height).data; return Array.from({ length: d.length / 4 }, (_, k) => [d[k * 4]!, d[k * 4 + 1]!, d[k * 4 + 2]!] as const); }, png.toString('base64'));
};
const light = (c: readonly number[]) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);

test('the glass is clear, follows the page when it scrolls, and white names stay readable over a white list', async ({ page }) => {
  await open(page, '#list');
  await expect(page.locator('.gtb')).toHaveAttribute('data-drawn', '');
  // the free ground between two tabs' names
  const ground = () => colours(page, 88, 12, 12, 40), worst = async () => Math.min(...(await ground()).map((c) => 1.05 / (light(c) + 0.05)));
  let changes = 0, before = '', sharpest = 0;
  for (const y of [0, 9, 23, 38, 52, 71, 300, 900]) {
    await page.evaluate((to) => scrollTo(0, to), y); await page.waitForTimeout(80);
    expect(await worst()).toBeGreaterThanOrEqual(4.5);
    // words and edges behind it are to be seen, not only a glow
    const row = (await colours(page, 40, 14, 190, 1)).map((c) => c[1]), now = row.join();
    if (now !== before) changes++; before = now;
    sharpest = Math.max(sharpest, ...row.slice(1).map((v, i) => Math.abs(v - row[i]!)));
  }
  expect(changes).toBeGreaterThanOrEqual(6); expect(sharpest).toBeGreaterThan(8);
});

test('until the picture behind has loaded the bar is frosted, not missing', async ({ page }) => {
  let go = () => {}; const wait = new Promise<void>((r) => { go = r; });
  await page.route('**/photo-*.jpg', async (route) => { await wait; await route.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page.locator('.gtb')).not.toHaveAttribute('data-drawn');
  await expect(page.locator('.gtb-glass')).toHaveCSS('opacity', '1');
  go();
  await expect(page.locator('.gtb')).toHaveAttribute('data-drawn', '');
});

test('a tap raises the lens, which travels to the tab as glass and sinks there; on the chosen tab it does so in place', async ({ page }) => {
  // every frame, read as it is drawn: where the pill is, and how much of the lens stands 2.5 px above the bar, where the bar itself does not swell to
  await page.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype.drawArrays, o = document.createElement('canvas'), x = o.getContext('2d', { willReadFrequently: true })!, w = window as unknown as { seen: { x: number; ink: number }[] };
    o.width = 362; o.height = 1; w.seen = [];
    WebGL2RenderingContext.prototype.drawArrays = function (...a) {
      draw.apply(this, a);
      if (this.getParameter(this.FRAMEBUFFER_BINDING)) return;
      const c = this.canvas, k = c.width / 362;
      x.clearRect(0, 0, 362, 1); x.drawImage(c, 0, 23.5 * k, c.width, k, 0, 0, 362, 1);
      w.seen.push({ x: new DOMMatrix(getComputedStyle(document.querySelector('.gtb-window')!).transform).m41 + 47, ink: x.getImageData(0, 0, 362, 1).data.filter((v, i) => i % 4 === 3 && v > 200).length });
    };
  });
  await open(page);
  const s = await spot(page), seen = () => page.evaluate(() => (window as unknown as { seen: { x: number; ink: number }[] }).seen);
  for (const [from, to] of [[0, 2], [2, 1], [1, 1]] as const) {
    await page.evaluate(() => { (window as unknown as { seen: unknown[] }).seen.length = 0; });
    await page.mouse.click(s.x(to), s.y);
    await expect(chosen(page)).toHaveText(['Home', 'Search', 'Profile'][to]!);
    await page.waitForTimeout(1200);
    const all = await seen(), up = all.filter((f) => f.ink > 20);
    expect(up.length).toBeGreaterThanOrEqual(8);
    if (from !== to) expect(up.some((f) => Math.abs(f.x - middle(to)) > 12)).toBe(true); // up on the way, not only once it is there
    expect(all.at(-1)!.ink).toBe(0);
    expect(all.at(-1)!.x).toBeCloseTo(middle(to), 0);
  }
});

test('holding raises the lens where the finger is, also on the selected tab, and letting go sinks it', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  for (const tab of [0, 1]) {
    await page.mouse.move(s.x(tab), s.y); await page.mouse.down();
    await expect.poll(() => lensInk(page)).toBeGreaterThan(20);
    await expect.poll(() => pillAt(page)).toBeCloseTo(held(tab), 0);
    await expect(chosen(page)).toHaveText('Home'); // nothing is chosen before the finger is lifted
    await page.mouse.up();
    await expect.poll(() => lensInk(page)).toBe(0);
  }
  await expect(chosen(page)).toHaveText('Search');
});

test('the very first press raises the lens step by step, without a pause', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  // the bar swells together with the lens, which moves the first tab outwards by 4.3 px
  await page.evaluate(() => { const seen: number[] = [], el = document.querySelector('.gtb-pill')!; (window as never as { seen: number[] }).seen = seen; const look = () => { seen.push(new DOMMatrix(getComputedStyle(el).transform).m41 + 47); requestAnimationFrame(look); }; look(); });
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(700);
  const seen = await page.evaluate(() => (window as never as { seen: number[] }).seen), low = Math.min(...seen);
  expect(low).toBeLessThan(held(0) + 0.5);
  expect(seen.slice(0, seen.indexOf(low) + 1).filter((v) => v < middle(0) - 0.15 && v > low + 0.15).length).toBeGreaterThanOrEqual(3);
  await page.mouse.up();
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
  await expect(chosen(page)).toHaveText('Search');
  await expect.poll(() => pillAt(page)).toBeCloseTo(middle(1), 0);
});

test('past the ends the lens holds back, and letting go far outside still lands on the last tab', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(300);
  await page.mouse.move(s.x(2) + 300, s.y + 200, { steps: 5 }); await page.waitForTimeout(100);
  const x = await pillAt(page);
  expect(x).toBeGreaterThan(middle(2)); expect(x).toBeLessThan(held(2) + 15);
  await page.mouse.up();
  await expect(chosen(page)).toHaveText('Profile');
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
  await expect(chosen(page)).toHaveText('Search');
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
  await expect(page.getByRole('tab', { name: 'Search' })).toBeFocused(); await expect(chosen(page)).toHaveText('Search');
  for (let k = 0; k < 4; k++) { expect(await lensInk(page)).toBe(0); await page.waitForTimeout(40); } // the keyboard raises nothing
  await page.keyboard.press('End'); await expect(chosen(page)).toHaveText('Profile');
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
  expect(await lensInk(page)).toBe(0);
  expect(await pillAt(page)).toBeCloseTo(middle(0), 0);
  await page.mouse.up();
  await expect(chosen(page)).toHaveText('Search');
  expect(await pillAt(page)).toBeCloseTo(middle(1), 0);
  await page.mouse.click(s.x(2), s.y);
  for (let k = 0; k < 4; k++) { expect(await lensInk(page)).toBe(0); await page.waitForTimeout(40); }
});

test('with less transparency the bar is solid, without blur or lens', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await open(page);
  expect(await page.locator('.gtb-glass').evaluate((el) => { const c = getComputedStyle(el); return [c.backdropFilter, c.backgroundColor]; })).toEqual(['none', 'rgb(30, 39, 49)']);
  await expect(page.locator('.gtb-lens canvas')).toHaveCount(0);
  const s = await spot(page); await page.mouse.click(s.x(2), s.y); await expect(chosen(page)).toHaveText('Profile');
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
  await expect(chosen(page)).toHaveText('Profile');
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
  await expect(chosen(page)).toHaveText('Profile');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await touch('touchStart', s.x(1)); await touch('touchEnd');
  await expect(chosen(page)).toHaveText('Search');
  await context.close();
});

test('a tap that lasts a little long, or slips a little, chooses the tab that was pressed', async ({ page }) => {
  await open(page);
  const s = await spot(page), names = ['Home', 'Search', 'Profile'];
  for (const [from, to, ms, slip] of [[0, 2, 140, 0], [0, 2, 200, 0], [2, 0, 160, 0], [0, 2, 25, 6], [2, 0, 25, -6], [0, 1, 25, 6]] as const) {
    await page.mouse.click(s.x(from), s.y);
    await expect.poll(() => pillAt(page)).toBeCloseTo(middle(from), 0);
    await page.mouse.move(s.x(to), s.y); await page.mouse.down();
    if (slip) await page.mouse.move(s.x(to) + slip, s.y + 2);
    await page.waitForTimeout(ms); await page.mouse.up();
    await expect(chosen(page)).toHaveText(names[to]!);
    await expect.poll(() => pillAt(page)).toBeCloseTo(middle(to), 0);
  }
});

test('after a drag that ends outside the bar a screen reader can still choose a tab at once', async ({ page }) => {
  await open(page);
  const s = await spot(page);
  await page.mouse.move(s.x(0), s.y); await page.mouse.down(); await page.waitForTimeout(300);
  await page.mouse.move(s.x(1), s.y, { steps: 4 }); await page.mouse.move(s.x(1), s.y - 200, { steps: 3 }); await page.mouse.up();
  await expect(chosen(page)).toHaveText('Search');
  await page.getByRole('tab', { name: 'Profile' }).evaluate((el) => (el as HTMLElement).click());
  await expect(chosen(page)).toHaveText('Profile');
});

test('when the phone takes the drawing away, the glass comes back', async ({ page }) => {
  await page.addInitScript(() => { const draw = WebGL2RenderingContext.prototype.drawArrays; WebGL2RenderingContext.prototype.drawArrays = function (...a) { (window as unknown as { gl: WebGL2RenderingContext }).gl = this; draw.apply(this, a); }; });
  await open(page);
  await expect(page.locator('.gtb')).toHaveAttribute('data-drawn', '');
  await page.waitForTimeout(1000);
  await page.locator('.gtb-lens canvas').evaluate((el) => { el.id = 'old'; (window as unknown as { gl: WebGL2RenderingContext }).gl.getExtension('WEBGL_lose_context')!.loseContext(); });
  await expect(page.locator('#old')).toHaveCount(0);
  await expect(page.locator('.gtb-lens canvas')).toHaveCount(1);
  await expect(page.locator('.gtb')).toHaveAttribute('data-drawn', '');
});

test('changing what is behind the bar never leaves it without its glass', async ({ page }) => {
  await open(page, '#list'); // the photo is then loaded for the first time by the switch
  await expect(page.locator('.gtb')).toHaveAttribute('data-drawn', '');
  await page.evaluate(() => { const w = window as unknown as { plain: number }; w.plain = 0; const look = () => { if (!document.querySelector('.gtb[data-drawn]')) w.plain++; requestAnimationFrame(look); }; look(); });
  for (let k = 0; k < 6; k++) for (const name of ['Photo', 'List']) { await page.getByRole('button', { name }).click(); await page.waitForTimeout(120); }
  expect(await page.evaluate(() => (window as unknown as { plain: number }).plain)).toBe(0);
});

test('the bar starts on a whole px on every phone width, so its names are sharp', async ({ page }) => {
  await open(page);
  for (const width of [320, 360, 375, 390, 393, 402, 412, 430, 440]) {
    await page.setViewportSize({ width, height: 800 });
    const { r } = await spot(page);
    expect(r.x % 1).toBe(0); expect(r.y % 1).toBe(0);
    expect(Math.abs(r.x + r.width / 2 - width / 2)).toBeLessThanOrEqual(0.5);
  }
});

test('forty hurried gestures leave the pill on the chosen tab', async ({ page }) => {
  await open(page, '#list');
  const s = await spot(page);
  let seed = 7; const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 5; round++) {
    for (let k = 0; k < 8; k++) {
      await page.mouse.move(s.r.x + 274 * any(), s.r.y + 62 * any()); await page.mouse.down(); await page.waitForTimeout(180 * any());
      for (let j = 0; j < 3; j++) await page.mouse.move(s.r.x - 60 + 394 * any(), s.y + 80 * (any() - 0.5));
      await page.mouse.up(); await page.waitForTimeout(100 * any());
    }
    const at = await page.getByRole('tab').evaluateAll((all) => all.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
    await expect.poll(() => pillAt(page)).toBeCloseTo(middle(at), 0);
    await expect.poll(() => lensInk(page)).toBe(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText((await chosen(page).textContent())!);
  }
});
