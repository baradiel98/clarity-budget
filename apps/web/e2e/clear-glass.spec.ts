import { expect, test, type Page } from '@playwright/test';
import { withoutWebGL2, startOver } from './helpers';

/** Clear glass: Budget's panes, and the phone's bottom bar on every screen (owner, 2026-12-23). Only the material changes. Sample data, phone size. */
const go = (page: Page, to: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, to);
async function open(page: Page, path = '/budget') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await page.locator('.shell').waitFor();
  await go(page, path);
}
const bar = (page: Page) => page.locator('.tabbar');
const barAlone = (page: Page) => page.evaluate(() => { const b = document.querySelector<HTMLElement>('.tabbar')!; return { crisp: b.dataset.crisp !== undefined, canvas: !!b.querySelector('canvas'), frost: getComputedStyle(b).backdropFilter }; });

test.use({ viewport: { width: 390, height: 844 } });

for (const scheme of ['light', 'dark'] as const) for (const path of ['/', '/transactions', '/budget', '/planning', '/reports']) {
  test(`${scheme}, ${path}: every tab name keeps 4.5:1 on the drawn glass, wherever the page is behind it`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await open(page, path);
    await expect(bar(page)).toHaveAttribute('data-crisp', '');
    await page.waitForTimeout(500);
    const height = Math.min(2100, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
    const names = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tabbar .tab-label')].map((l) => ({ name: l.textContent!, color: getComputedStyle(l).color })));
    let worst = { name: '', ratio: 99 };
    for (let y = height; y >= 0; y -= 150) { // upwards, so the bar stays
      await page.evaluate((to) => scrollTo(0, to), y);
      await page.waitForTimeout(260);
      const { boxes, clip } = await page.evaluate(() => { const b = document.querySelector('.tabbar')!.getBoundingClientRect(); return { clip: { x: b.x, y: b.y, width: b.width, height: b.height }, boxes: [...document.querySelectorAll<HTMLElement>('.tabbar .tab-label')].map((l) => { const r = l.getBoundingClientRect(); return { x: r.x - b.x, y: r.y - b.y, w: r.width, h: r.height }; }) }; });
      if (clip.y > 800) continue;
      await page.evaluate(() => document.querySelectorAll<HTMLElement>('.tabbar .tab').forEach((t) => { t.style.visibility = 'hidden'; }));
      const png = (await page.screenshot({ clip })).toString('base64');
      await page.evaluate(() => document.querySelectorAll<HTMLElement>('.tabbar .tab').forEach((t) => { t.style.visibility = ''; }));
      const found = await page.evaluate(async ({ png, boxes, names }) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), c = document.createElement('canvas');
        c.width = image.width; c.height = image.height;
        const ctx = c.getContext('2d')!; ctx.drawImage(image, 0, 0);
        const lum = (v: number[]) => { const f = (n: number) => { const s = n / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(v[0]!) + 0.7152 * f(v[1]!) + 0.0722 * f(v[2]!); };
        return boxes.map((b, i) => {
          const ink = lum(names[i]!.color.match(/\d+/g)!.map(Number)), d = ctx.getImageData(Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)).data;
          let ratio = 99;
          for (let k = 0; k < d.length; k += 4) { const u = lum([d[k]!, d[k + 1]!, d[k + 2]!]); ratio = Math.min(ratio, (Math.max(ink, u) + 0.05) / (Math.min(ink, u) + 0.05)); }
          return { name: names[i]!.name, ratio };
        });
      }, { png, boxes, names });
      for (const f of found) if (f.ratio < worst.ratio) worst = f;
    }
    expect(worst.ratio, `${worst.name} ${worst.ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
  });
}

test('the same glass on every tab, one drawing that stays; Liquid and Classic keep the bars they had', async ({ page }) => {
  await open(page, '/');
  await expect(page.locator('.glass-bar')).toHaveCount(1);
  await page.locator('.glass-bar').evaluate((c) => { (c as HTMLElement).dataset.first = ''; });
  for (const name of ['Transactions', 'Budget', 'Planning', 'Reports', 'Home']) {
    await bar(page).getByRole('link', { name }).click();
    await expect(bar(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    const now = await barAlone(page);
    expect(now, name).toMatchObject({ crisp: true, canvas: true });
    expect(now.frost, name).toContain('blur(3px)'); // the page stays soft behind the names, as on iOS (owner's recording)
    await expect(page.locator('.glass-bar[data-first]')).toHaveCount(1);
  }
  for (const style of ['Liquid', 'Classic']) {
    await go(page, '/settings#preferences');
    await page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: style }).click();
    for (const path of ['/', '/budget']) { await go(page, path); await expect.poll(() => barAlone(page), `${style} ${path}`).toMatchObject({ crisp: false, canvas: false }); }
  }
});

for (const [from, dir, lands] of [['/', 1, 'transactions'], ['/reports', -1, 'planning']] as const) test(`sliding from ${from} bends the names exactly as it does from Budget`, async ({ page }) => {
  await open(page, from);
  await page.waitForTimeout(600);
  const r = (await bar(page).locator('.tab[aria-current]').boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + dir * i * 9, y);
  await expect(bar(page)).toHaveAttribute('data-pictured', '');
  await page.mouse.up();
  await expect(page).toHaveURL(new RegExp(`/${lands}$`));
  await expect(bar(page)).toHaveAttribute('data-crisp', '');
});

test('sliding the lens bends pictures of the names, then the real ones are back; letting go opens the tab', async ({ page }) => {
  await open(page);
  await page.waitForTimeout(600);
  const r = (await bar(page).boundingBox())!, y = r.y + r.height / 2;
  await page.mouse.move(r.x + r.width / 2, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.width / 2 - i * 9, y);
  await expect(bar(page)).toHaveAttribute('data-pictured', '');
  await page.mouse.up();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(bar(page)).not.toHaveAttribute('data-pictured', '');
  await expect(bar(page).getByRole('link', { name: 'Transactions' })).toHaveCSS('opacity', '1');
});

test('by night no sharp star on Budget, where it could be read as part of an amount; and no pane filters what is behind it, which made scrolling stutter', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, '/');
  const stars = () => page.locator('.sky > b').evaluate((e) => ['::before', '::after'].map((side) => getComputedStyle(e, side).backgroundImage));
  for (const image of await stars()) expect(image).toContain('rgb(88, 94, 128)'); // sharp on Home, and dim enough to lie behind words (Phase 61)
  await go(page, '/budget');
  await expect(page.locator('.clear-glass .ltile').first()).toBeVisible();
  for (const image of await stars()) { expect(image).toContain('color(srgb 0.345098 0.368627 0.501961 / 0.6)'); expect(image).not.toMatch(/rgb\((255, 255, 255|88, 94, 128)\)/); }
  expect(await page.locator('.clear-glass :is(.card, .ltile)').evaluateAll((els) => els.map((e) => getComputedStyle(e).backdropFilter).filter((f) => f !== 'none'))).toEqual([]);
});

test('sliding the lens hands no picture of the page to the graphics chip at every frame: that is what made it lag', async ({ page }) => {
  await page.addInitScript(() => {
    const own = WebGL2RenderingContext.prototype.texImage2D, n = { pictures: 0 };
    (window as unknown as { __n: typeof n }).__n = n;
    WebGL2RenderingContext.prototype.texImage2D = function (this: WebGL2RenderingContext, ...a: unknown[]) { if (a.at(-1)) n.pictures++; return (own as (...x: unknown[]) => void).apply(this, a); } as typeof own;
  });
  await open(page, '/');
  await page.waitForTimeout(800);
  const r = (await bar(page).boundingBox())!, y = r.y + r.height / 2, pictures = () => page.evaluate(() => (window as unknown as { __n: { pictures: number } }).__n.pictures);
  await page.mouse.move(r.x + 40, y);
  await page.mouse.down();
  await page.mouse.move(r.x + 60, y);
  await expect(bar(page)).toHaveAttribute('data-pictured', '');
  const first = await pictures();
  expect(first).toBeGreaterThan(0); // the names, once
  for (let i = 0; i < 40; i++) await page.mouse.move(r.x + 60 + i * 6, y);
  expect(await pictures() - first).toBeLessThanOrEqual(2);
  await page.mouse.up();
});

test('no white outlines, and the bent strips stay thin: the liquid still stands exactly as high as the share spent', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const tiles = await page.locator('.clear-glass .budget-row.ltile').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect(), l = el.querySelector('.liquid')!.getBoundingClientRect(), box = el.querySelector('.liquid-box')!.getBoundingClientRect(), pct = Number(el.style.getPropertyValue('--f'));
    return { pct, border: getComputedStyle(el).borderTopWidth, rise: ((r.bottom - l.top) / r.height) * 100, above: parseFloat(getComputedStyle(el, '::before').borderTopWidth), below: r.bottom - Math.min(l.bottom, box.bottom), shown: getComputedStyle(el, '::before').display !== 'none',
      white: [...getComputedStyle(el, '::after').boxShadow.matchAll(/rgba\(255, 255, 255, ([\d.]+)\)/g)].map((m) => Number(m[1])) };
  }));
  expect(tiles.length).toBeGreaterThan(3);
  for (const t of tiles) {
    expect(t.border).toBe('0px');
    expect(Math.abs(t.rise - t.pct)).toBeLessThan(1);
    expect(t.above).toBeGreaterThan(0);
    expect(t.above).toBeLessThanOrEqual(7);
    if (t.pct > 0 && t.pct < 100) expect(t.below).toBeGreaterThan(0); else expect(t.below).toBe(0); // all liquid, or none
    expect(t.shown).toBe(t.pct > 0); // nothing spent: no liquid anywhere
    expect(t.below).toBeLessThanOrEqual(7.1);
    expect(t.white.length).toBeGreaterThan(0);
    expect(Math.max(...t.white)).toBeLessThan(0.45); // it was 0.98
  }
});

test('Safari, which does not know prefers-reduced-transparency, gets the glass too, and the bar keeps its size', async ({ page }) => {
  // an unknown setting is skipped by Chromium exactly as by Safari: rename it in every stylesheet
  let renamed = 0;
  await page.route(/\.css(\?|$)/, async (route) => {
    const res = await route.fetch(), css = await res.text();
    renamed += css.split('prefers-reduced-transparency').length - 1;
    await route.fulfill({ response: res, body: css.replaceAll('prefers-reduced-transparency', 'prefers-something-unknown') });
  });
  await open(page);
  await expect(page.locator('.glass-bar')).toHaveCount(1);
  expect(renamed).toBeGreaterThan(0);
  const size = (await bar(page).boundingBox())!;
  expect(size.height).toBeLessThan(80);
  await page.waitForTimeout(2500); // it used to grow until it covered the screen
  expect(await bar(page).boundingBox()).toEqual(size);
  expect(await page.locator('.glass-bar').evaluate((e) => getComputedStyle(e).position)).toBe('absolute');
  expect(await page.locator('.budget-row.ltile').first().evaluate((e) => getComputedStyle(e, '::after').boxShadow)).toContain('inset');
});

test('Reduce Motion: drawn once and then left alone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(bar(page)).toHaveAttribute('data-crisp', '');
  await page.waitForTimeout(3200);
  expect(await page.evaluate(() => new Promise<number>((done) => {
    const own = WebGL2RenderingContext.prototype.drawArrays; let n = 0;
    WebGL2RenderingContext.prototype.drawArrays = function (...a) { n++; return own.apply(this, a); };
    setTimeout(() => { WebGL2RenderingContext.prototype.drawArrays = own; done(n); }, 1500);
  }))).toBe(0);
});

test('without WebGL2, and with more contrast, the bar stays the stylesheet’s own', async ({ page, browser }) => {
  await withoutWebGL2(page);
  await open(page);
  await page.waitForTimeout(300);
  expect(await barAlone(page)).toMatchObject({ crisp: false, canvas: false });
  expect((await barAlone(page)).frost).toContain('blur');
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, contrast: 'more', baseURL: 'http://localhost:4173' });
  const p = await other.newPage();
  await open(p);
  await p.waitForTimeout(300);
  expect(await barAlone(p)).toMatchObject({ crisp: false, canvas: false });
  expect(await p.locator('.budget-row.ltile').first().evaluate((e) => getComputedStyle(e).backgroundImage)).toBe('none'); // a solid tile
  await other.close();
});

test('a chosen tab: the pill sets off at once, without waiting for the page, and the page being left does not jump up', async ({ page }) => {
  await open(page, '/reports');
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300);
  const seen = await page.evaluate(() => new Promise<{ aimedFirst: boolean; oldPageAt: number[]; newPageAt: number }>((done) => {
    const old = document.querySelector('.main-inner'), lens = document.querySelector<HTMLElement>('.tab-lens')!, was = lens.style.transform, oldPageAt: number[] = [];
    document.querySelector<HTMLElement>('.tabbar a[href="/planning"]')!.click();
    let aimedFirst = false;
    const watch = new MutationObserver(() => { if (lens.style.transform !== was && document.querySelector('.main-inner') === old) aimedFirst = true; });
    watch.observe(lens, { attributes: true });
    const look = () => {
      if (document.querySelector('.main-inner') === old) { oldPageAt.push(window.scrollY); requestAnimationFrame(look); return; }
      watch.disconnect();
      done({ aimedFirst, oldPageAt, newPageAt: window.scrollY });
    };
    requestAnimationFrame(look);
  }));
  expect(seen.aimedFirst).toBe(true);
  for (const y of seen.oldPageAt) expect(y).toBe(300);
  expect(seen.newPageAt).toBe(0);
  await expect(page).toHaveURL(/\/planning$/);
  await page.goBack();
  await expect(bar(page).locator('a[href="/reports"]')).toHaveAttribute('aria-current', 'page');
  const apart = () => page.evaluate(() => { const c = (e: Element) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }; return Math.abs(c(document.querySelector('.tab-lens')!) - c(document.querySelector('.tabbar a[href="/reports"]')!)); });
  await expect.poll(apart).toBeLessThan(1);
});

/** What the drawing was told at each frame. */
const listen = (page: Page) => page.addInitScript(() => {
  const G = WebGL2RenderingContext.prototype, place = G.getUniformLocation, one = G.uniform1f, four = G.uniform4fv, names = new WeakMap<object, string>(), told = { lift: [] as number[], lens: [] as number[][] };
  (window as unknown as { __told: typeof told }).__told = told;
  G.getUniformLocation = function (p, n) { const l = place.call(this, p, n); if (l) names.set(l, n); return l; };
  G.uniform1f = function (l, v) { if (l && names.get(l) === 'uLift') told.lift.push(v); one.call(this, l, v); };
  G.uniform4fv = function (this: WebGL2RenderingContext, l: WebGLUniformLocation | null, v: Float32List) { if (l && names.get(l) === 'uLens') told.lens.push([...v]); four.call(this, l, v); } as typeof four;
});
const told = (page: Page) => page.evaluate(() => (window as unknown as { __told: { lift: number[]; lens: number[][] } }).__told);

test('as in the owner’s recording: a pill at rest; under a finger the bar swells and the pill rises into a lens taller than the bar; let go, it sinks back on the chosen tab', async ({ page }) => {
  await listen(page);
  await open(page, '/');
  await expect.poll(async () => (await told(page)).lift.at(-1)).toBe(0);
  const rest = (await bar(page).boundingBox())!, pill = (await told(page)).lens.at(-1)!;
  expect(pill[3]! * 2).toBeLessThan(rest.height - 6); // inside the bar, with a margin
  await page.mouse.move(rest.x + pill[0]!, rest.y + rest.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await told(page)).lift.at(-1)!).toBeGreaterThan(0.95);
  await expect.poll(async () => (await told(page)).lens.at(-1)![3]! * 2).toBeGreaterThan(rest.height + 6); // stands out above and below
  await expect.poll(async () => (await bar(page).boundingBox())!.width / rest.width).toBeGreaterThan(1.02);
  await expect(bar(page)).toHaveAttribute('data-pictured', '');
  const swollen = (await bar(page).boundingBox())!;
  expect(swollen.x).toBeGreaterThanOrEqual(0);
  expect(swollen.x + swollen.width).toBeLessThanOrEqual(390);
  await page.mouse.up();
  await expect.poll(async () => (await told(page)).lift.at(-1)).toBe(0);
  await expect(bar(page)).not.toHaveAttribute('data-pictured'); // the names are real, sharp text again
  await expect(bar(page)).not.toHaveAttribute('data-lifted');
  // a tap elsewhere: up, over and down again
  const before = (await told(page)).lift.length;
  await bar(page).locator('a[href="/reports"]').click();
  await expect.poll(async () => Math.max(...(await told(page)).lift.slice(before))).toBeGreaterThan(0.6);
  await expect.poll(async () => (await told(page)).lift.at(-1)).toBe(0);
  const off = await page.evaluate((x) => { const b = document.querySelector('.tabbar')!.getBoundingClientRect(), t = document.querySelector('.tabbar a[href="/reports"]')!.getBoundingClientRect(); return Math.abs(b.left + x - t.left - t.width / 2); }, (await told(page)).lens.at(-1)![0]!);
  expect(off).toBeLessThan(1);
});

for (const width of [320, 360, 430, 600, 900]) test(`${width} px: the bar under a finger is never wider than the screen, and nor is its drawing at rest`, async ({ page }) => {
  await open(page, '/');
  await page.setViewportSize({ width, height: 844 });
  const drawing = () => page.locator('.glass-bar').evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; });
  await expect.poll(drawing).toEqual([0, width]);
  const rest = (await bar(page).boundingBox())!;
  await page.mouse.move(rest.x + 40, rest.y + rest.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await bar(page).boundingBox())!.width / rest.width).toBeGreaterThan(1.0145);
  await page.waitForTimeout(350);
  const swollen = (await bar(page).boundingBox())!;
  expect(swollen.x).toBeGreaterThanOrEqual(0);
  expect(swollen.x + swollen.width).toBeLessThanOrEqual(width);
  await page.mouse.up();
});

test('Reduce Motion: no lens and no swelling, the pill is simply on the chosen tab', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await listen(page);
  await open(page, '/');
  const rest = (await bar(page).boundingBox())!;
  await page.mouse.move(rest.x + 40, rest.y + rest.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(rest.x + 40 + i * 12, rest.y + rest.height / 2);
  expect((await bar(page).boundingBox())!.width).toBe(rest.width);
  await page.mouse.up();
  await expect(page).not.toHaveURL(/\/$/);
  await page.waitForTimeout(300);
  expect(Math.max(...(await told(page)).lift)).toBe(0);
});

test('on black (OLED) the chosen tab still shows: its pill is darker than the bar beside it, on every tab', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await open(page, '/');
  await page.evaluate(() => document.documentElement.setAttribute('data-dark-style', 'oled'));
  for (const to of ['/', '/transactions', '/budget', '/planning', '/reports']) {
    await bar(page).locator(`a[href="${to}"]`).click();
    await expect(bar(page).locator(`a[href="${to}"]`)).toHaveAttribute('aria-current', 'page');
    await expect.poll(async () => {
      const shot = (await bar(page).screenshot()).toString('base64');
      return page.evaluate(async (data) => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))])), at = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
        at.drawImage(img, 0, 0);
        const b = document.querySelector('.tabbar')!.getBoundingClientRect(), l = document.querySelector('.tab-lens')!.getBoundingClientRect(), k = img.width / b.width;
        const light = (x: number) => { const p = at.getImageData(Math.round(x * k), Math.round((b.height / 2 - 6) * k), 3, 3).data; let s = 0; for (let i = 0; i < p.length; i += 4) { const f = (v: number) => (v / 255) ** 2.2; s += 0.2126 * f(p[i]!) + 0.7152 * f(p[i + 1]!) + 0.0722 * f(p[i + 2]!); } return s / 9; };
        const left = l.left - b.left, right = left + l.width, beside = left > 24 ? left - 7 : right + 6;
        return (light(beside) + 0.05) / (light(left > 24 ? left + 11 : right - 12) + 0.05);
      }, shot);
    }, { message: to }).toBeGreaterThan(1.08);
  }
});
