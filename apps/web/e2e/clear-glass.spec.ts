import { expect, test, type Page } from '@playwright/test';

/** Clear glass on the Budget screen (owner, 2026-12-23). Only the material changes, and only there. Sample data, phone size. */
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

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: every tab name keeps 4.5:1 on the drawn glass, wherever the page is behind it`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await open(page);
    await expect(bar(page)).toHaveAttribute('data-crisp', '');
    const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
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

test('only on Budget: other screens keep the bar they had, and coming back brings the glass again', async ({ page }) => {
  await open(page, '/');
  expect(await barAlone(page)).toMatchObject({ crisp: false, canvas: false });
  await bar(page).getByRole('link', { name: 'Budget' }).click();
  await expect(page.locator('.glass-bar')).toHaveCount(1);
  expect((await barAlone(page)).frost).toBe('none');
  // while the glass clears away, the names are the real ones: they never go with it
  const seen = page.evaluate(() => new Promise<{ going: number; hidden: number }>((done) => {
    const n = { going: 0, hidden: 0 }, end = performance.now() + 1500;
    const look = () => {
      if (document.querySelector('.glass-bar.going')) { n.going++; if ([...document.querySelectorAll('.tabbar .tab')].some((t) => getComputedStyle(t).opacity !== '1')) n.hidden++; }
      if (performance.now() < end) requestAnimationFrame(look); else done(n);
    };
    look();
  }));
  await bar(page).getByRole('link', { name: 'Planning' }).click();
  const fade = await seen;
  expect(fade.going).toBeGreaterThan(0);
  expect(fade.hidden).toBe(0);
  await expect(page.locator('.glass-bar')).toHaveCount(0);
  await expect.poll(async () => (await barAlone(page)).frost).toContain('blur');
  await bar(page).getByRole('link', { name: 'Budget' }).click();
  await expect(page.locator('.glass-bar')).toHaveCount(1);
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

test('by night no sharp star shows through a pane, where it could be read as part of an amount', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(page.locator('.clear-glass .budget-row.ltile').first()).toHaveCSS('backdrop-filter', 'blur(4px)');
  await expect(page.locator('.clear-glass .card:not(:has(> .liquid-tiles))').first()).toHaveCSS('backdrop-filter', 'blur(4px)');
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
  await page.addInitScript(() => { const own = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return k === 'webgl2' ? null : (own as (...x: unknown[]) => unknown).call(this, k, ...a); } as typeof own; });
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
