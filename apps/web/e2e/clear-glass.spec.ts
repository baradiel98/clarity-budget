import { expect, test, type Page } from '@playwright/test';
import { withoutWebGL2 } from './helpers';

/** Clear glass: Budget's panes, and the phone's bottom bar on every screen (owner, 2026-12-23). Only the material changes. Sample data, phone size. */
const go = (page: Page, to: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, to);
async function open(page: Page, path = '/budget') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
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
    expect(await barAlone(page), name).toEqual({ crisp: true, canvas: true, frost: 'none' });
    await expect(page.locator('.glass-bar[data-first]')).toHaveCount(1);
  }
  for (const style of ['Liquid', 'Classic']) {
    await go(page, '/settings');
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
  for (const image of await stars()) expect(image).toContain('rgb(255, 255, 255)'); // sharp on Home, as before
  await go(page, '/budget');
  await expect(page.locator('.clear-glass .ltile').first()).toBeVisible();
  for (const image of await stars()) { expect(image).toContain('rgba(255, 255, 255, 0.3)'); expect(image).not.toContain('rgb(255, 255, 255)'); }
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
    const r = el.getBoundingClientRect(), l = el.querySelector('.liquid')!.getBoundingClientRect(), pct = Number(el.style.getPropertyValue('--f'));
    return { pct, border: getComputedStyle(el).borderTopWidth, rise: ((r.bottom - l.top) / r.height) * 100, above: parseFloat(getComputedStyle(el, '::before').borderTopWidth), below: r.bottom - l.bottom, shown: getComputedStyle(el, '::before').display !== 'none',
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
