import { expect, test, type Locator, type Page } from './test';
import { startOver } from './helpers';

/**
 * The bottom bar's lens after the glass tab bar demo (owner, 2026-12-25): a tap shows it, the names under it take the look's
 * accent, and two faults. What was there before stays in clear-glass.spec.ts. Sample data, phone size.
 */
const bar = (page: Page) => page.locator('.tabbar');
const tab = (page: Page, href: string): Locator => bar(page).locator(`a[href="${href}"]`);
interface Told { lift: [number, number][]; zoom: number[]; wide: number; ink: boolean; gl: WebGL2RenderingContext | null }
const TOLD = '__told';
/** Follows what the drawing is told, can leave the names out (`ink`), and can paint a tab's name as a solid block, so that its colour can be read anywhere on it. */
const listen = (page: Page, blocks = false) => page.addInitScript(({ blocks, key }) => {
  const G = WebGL2RenderingContext.prototype, place = G.getUniformLocation, one = G.uniform1f, draw = G.drawArrays, names = new WeakMap<object, string>();
  const told: Told = { lift: [], zoom: [], wide: 0, ink: true, gl: null };
  (window as unknown as Record<string, Told>)[key] = told;
  G.getUniformLocation = function (p, n) { const l = place.call(this, p, n); if (l) names.set(l, n); return l; };
  G.uniform1f = function (l, v) {
    const n = l && names.get(l);
    if (n === 'uLift') told.lift.push([performance.now(), v]);
    if (n === 'uZoom') told.zoom.push(v);
    one.call(this, l, n === 'uInk' && !told.ink ? 0 : v);
  };
  const four = G.uniform4fv;
  G.uniform4fv = function (this: WebGL2RenderingContext, l: WebGLUniformLocation | null, v: Float32List) { if (l && names.get(l) === 'uLens') told.wide = v[2]!; four.call(this, l, v); } as typeof four;
  G.drawArrays = function (...a) { if ((this.canvas as HTMLCanvasElement).classList?.contains('glass-bar')) told.gl = this; draw.apply(this, a); };
  if (blocks) {
    const C = CanvasRenderingContext2D.prototype, write = C.fillText;
    C.fillText = function (t, x, y) { if ([...document.querySelectorAll('.tabbar .tab-label')].some((l) => l.textContent === t)) this.fillRect(x, y - 10, this.measureText(t).width, 12); else write.call(this, t, x, y); };
  }
}, { blocks, key: TOLD });
const lift = (page: Page) => page.evaluate((k) => (window as unknown as Record<string, Told>)[k]!.lift, TOLD);
const now = async (page: Page) => (await lift(page)).at(-1)![1];
async function open(page: Page, path = '/') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await page.locator('.shell').waitFor();
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
  await expect(bar(page)).toHaveAttribute('data-crisp', '');
  await expect(tab(page, path)).toHaveAttribute('aria-current', 'page');
}
const middle = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** The longest unbroken time the lens stood more than half way up since the `from`th frame, in ms. */
const stood = (all: [number, number][], from: number) => { let most = 0, since: number | null = null; for (const [t, v] of all.slice(from)) { if (v > 0.5) { since ??= t; most = Math.max(most, t - since); } else since = null; } return most; };

test.use({ viewport: { width: 390, height: 844 } });

for (const [what, from, to] of [['a tab beside it', '/', '/transactions'], ['the far end', '/reports', '/'], ['the tab one is on', '/budget', '/budget']] as const) {
  test(`a tap on ${what}: the lens rises all the way and is seen, then sinks back`, async ({ page }) => {
    await listen(page);
    await open(page, from);
    await expect.poll(() => now(page)).toBe(0);
    const { x, y } = await middle(tab(page, to)), before = (await lift(page)).length;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up(); // as short as a tap can be
    await expect(tab(page, to)).toHaveAttribute('aria-current', 'page');
    await expect.poll(async () => { const l = await lift(page); return l.length > before + 5 && l.at(-1)![1] === 0; }).toBe(true);
    const seen = await lift(page);
    expect(Math.max(...seen.slice(before).map((l) => l[1]))).toBeGreaterThan(0.95);
    expect(stood(seen, before)).toBeGreaterThan(250); // it was 50 to 220 ms
  });
}

test('chosen from the keyboard, the pill only slides', async ({ page }) => {
  await listen(page);
  await open(page, '/');
  await expect.poll(() => now(page)).toBe(0);
  const before = (await lift(page)).length;
  await tab(page, '/reports').focus();
  await page.keyboard.press('Enter');
  await expect(tab(page, '/reports')).toHaveAttribute('aria-current', 'page');
  await page.waitForTimeout(700);
  expect(Math.max(...(await lift(page)).slice(before).map((l) => l[1]))).toBeLessThan(0.05);
});

test('a finger the page takes away (it scrolls) leaves no lens standing', async ({ page }) => {
  await listen(page);
  await open(page, '/');
  const { x, y } = await middle(tab(page, '/'));
  await tab(page, '/').dispatchEvent('pointerdown', { pointerId: 7, isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true });
  await expect.poll(() => now(page)).toBeGreaterThan(0.2);
  const at = await page.evaluate(() => performance.now());
  await tab(page, '/').dispatchEvent('pointercancel', { pointerId: 7, isPrimary: true, bubbles: true });
  await expect.poll(() => now(page)).toBe(0);
  const after = (await lift(page)).filter(([t]) => t > at + 120).map((l) => l[1]);
  for (let i = 1; i < after.length; i++) expect(after[i]!).toBeLessThanOrEqual(after[i - 1]! + 0.02); // straight down
});

for (const [width, locale] of [[390, 'en-US'], [390, 'es-MX'], [360, 'es-MX']] as const) test(`${width} px, ${locale}: a long name is enlarged less than a short one, and stays clear of the rim`, async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ viewport: { width, height: 844 }, locale, baseURL })).newPage();
  await listen(page);
  await open(page, '/');
  const zoom = async (href: string) => {
    const { x, y } = await middle(tab(page, href));
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 9.5, y); await page.mouse.move(x, y, { steps: 3 }); // over a tab one is not on, as while sliding
    await page.waitForTimeout(900);
    const [z, half] = await page.evaluate((k) => { const t = (window as unknown as Record<string, Told>)[k]!; return [t.zoom.at(-1)!, t.wide]; }, TOLD);
    const name = await tab(page, href).locator('.tab-label').evaluate((e) => (e as HTMLElement).offsetWidth);
    await page.mouse.up();
    await expect.poll(() => now(page)).toBe(0);
    return { z, room: half! - (name / 2) * (1 + z!) };
  };
  const short = await zoom('/reports'), long = await zoom('/transactions'), planning = await zoom('/planning');
  expect(long.z).toBeLessThanOrEqual(short.z);
  if (locale === 'en-US') expect(short.z).toBeGreaterThan(0.2); // Spanish names are longer
  for (const n of [short, long, planning]) { expect(n.z).toBeGreaterThan(0.09); expect(n.room).toBeGreaterThan(16); }
  await page.context().close();
});

for (const mode of ['light', 'dark', 'oled'] as const) test(`${mode}: the name under the lens reads at 4.5:1 in all six colours, over the page and over white and black`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: mode === 'light' ? 'light' : 'dark' });
  await listen(page, true);
  await open(page, '/transactions');
  const { x, y } = await middle(tab(page, '/transactions'));
  if (mode === 'oled') await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dataset.darkStyle = 'oled'; });
  await page.evaluate(() => { const c = document.createElement('div'); c.className = 'card'; c.id = 'behind'; document.querySelector('.main')!.append(c); });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect.poll(() => now(page)).toBeGreaterThan(0.99);
  const plain: string[] = [];
  for (const look of ['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl']) for (const over of ['', '#fff', '#000']) {
    await page.evaluate(([look, over]) => {
      document.documentElement.dataset.look = look;
      document.getElementById('behind')!.style.cssText = over ? `position:fixed;inset:auto 0 0 0;height:200px;margin:0;border-radius:0;z-index:1;opacity:1;animation:none;background:${over} !important` : 'display:none';
    }, [look, over] as const);
    await page.mouse.move(x, y + 1); await page.mouse.move(x, y); // it draws again
    await page.waitForTimeout(450);
    await expect(bar(page)).toHaveAttribute('data-pictured', ''); // the icons' pictures in this look's colour have to load first
    await page.waitForTimeout(100);
    // the name as a solid block, then the same glass without it, as they are on the screen. The whole bar is
    // photographed: a picture of the name alone makes the browser work out the frost behind it differently.
    const whole = { x: 0, y: 700, width: 390, height: 144 };
    const clip = await page.evaluate(() => { const r = document.querySelector('.tabbar a[href="/transactions"] .tab-label')!.getBoundingClientRect(); return { x: Math.round(r.x + 8), y: Math.round(r.y + 6), width: Math.round(r.width - 16), height: 6 }; });
    // Phase 64: the name changes its ink over a moment, longer on a busy machine: photographed once it has stopped changing
    for (let last = '', tries = 0; tries < 8; tries++) { const next = (await page.screenshot({ clip })).toString('base64'); if (next === last) break; last = next; await page.waitForTimeout(150); }
    const inked = (await page.screenshot({ clip: whole })).toString('base64');
    const names = (on: boolean) => page.evaluate(([k, on]) => { (window as unknown as Record<string, Told>)[k]!.ink = on; }, [TOLD, on] as const);
    await names(false);
    await page.mouse.move(x, y + 1); await page.mouse.move(x, y);
    await page.waitForTimeout(250);
    const bare = (await page.screenshot({ clip: whole })).toString('base64');
    await names(true);
    const worst = await page.evaluate(async ([a, b, clip, night]) => {
      const pixels = async (png: string) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), c = document.createElement('canvas').getContext('2d')!; c.canvas.width = i.width; c.canvas.height = i.height; c.drawImage(i, 0, 0); return c.getImageData(clip.x, clip.y - 700, clip.width, clip.height).data; };
      const [name, glass] = [await pixels(a), await pixels(b)];
      const lum = (d: Uint8ClampedArray, i: number) => { const f = (n: number) => { const v = n / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(d[i]!) + 0.7152 * f(d[i + 1]!) + 0.0722 * f(d[i + 2]!); };
      let ratio = 99;
      for (let i = 0; i < name.length; i += 4) { const x = lum(name, i), y = lum(glass, i); ratio = Math.min(ratio, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)); }
      const probe = document.createElement('i'); probe.style.color = night ? 'var(--c-text)' : 'var(--c-accent)'; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove();
      return { ratio, ink: [name[0]!, name[1]!, name[2]!], glass: [glass[0]!, glass[1]!, glass[2]!], accent };
    }, [inked, bare, clip, mode !== 'light'] as const);
    console.log(`lens | ${mode} | ${look} | ${over || 'page'} | ${worst.ratio.toFixed(2)}:1 | ink ${worst.ink.join(',')} on ${worst.glass.join(',')} | meant ${worst.accent}`);
    expect(worst.ratio, `${look} over ${over || 'the page'}`).toBeGreaterThanOrEqual(4.5);
    if (!over && worst.ink.some((v, i) => Math.abs(v - Number(worst.accent.match(/\d+/g)![i])) > 6)) plain.push(look);
  }
  expect(plain).toEqual([]); // over the page: the accent in full by day, white by night (owner, 2026-12-25: "Keep names white")
  await page.mouse.up();
});

test('after a slide by touch, a tab chosen with a screen reader opens at the first try', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL })).newPage();
  await open(page, '/');
  const from = await middle(tab(page, '/')), to = await middle(tab(page, '/budget')), cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: from.y, id: 1 }] });
  await touch('touchStart', from.x);
  for (let i = 1; i <= 8; i++) await touch('touchMove', from.x + ((to.x - from.x) * i) / 8);
  await touch('touchEnd');
  await expect(page).toHaveURL(/\/budget$/);
  await page.waitForTimeout(300);
  await tab(page, '/planning').evaluate((e: HTMLElement) => e.click());
  await expect(page).toHaveURL(/\/planning$/);
  await page.context().close();
});

test('a mouse that leaps off the bar and is let go outside leaves no lens standing', async ({ page }) => {
  await listen(page);
  await open(page, '/');
  const { x, y } = await middle(tab(page, '/budget'));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect.poll(() => now(page)).toBeGreaterThan(0.9);
  await page.mouse.move(x, y - 300);
  await page.mouse.up();
  await expect.poll(() => now(page)).toBe(0);
  await expect(bar(page)).not.toHaveAttribute('data-lifted');
  await expect(page).toHaveURL(/\/$/);
});

test('the click a mouse sends after a slide still does not count', async ({ page }) => {
  await open(page, '/');
  const from = await middle(tab(page, '/')), to = await middle(tab(page, '/budget'));
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect(page).toHaveURL(/\/budget$/);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/budget$/);
});

test('the browser takes the drawing away: the bar keeps working, and the glass comes back by itself', async ({ page }) => {
  await listen(page);
  await open(page, '/');
  await expect.poll(() => now(page)).toBe(0);
  await page.locator('.glass-bar').evaluate((c) => { (c as HTMLElement).dataset.first = ''; });
  await page.evaluate((k) => (window as unknown as Record<string, Told>)[k]!.gl!.getExtension('WEBGL_lose_context')!.loseContext(), TOLD);
  await expect(page.locator('.glass-bar[data-first]')).toHaveCount(0);
  await tab(page, '/budget').click();
  await expect(page).toHaveURL(/\/budget$/);
  await expect(page.locator('.glass-bar')).toHaveCount(1);
  const before = (await lift(page)).length;
  await tab(page, '/reports').click();
  await expect.poll(async () => Math.max(0, ...(await lift(page)).slice(before).map((l) => l[1]))).toBeGreaterThan(0.95);
});
