import { expect, test, type Page } from '@playwright/test';
import { useBars, DAY, skyContrast } from './helpers';

/**
 * Phase 24 (owner: "Finish the new look"): white cards on a pale ground, category icons on a tint of their colour, budget
 * rings, and a blue top on Home only. Hand-checked (sample data, Nov 13, 2026): white on #2457D6 = 6.2:1, on #1F48B8 = 7.9:1;
 * five budgets left: $333.55, $129.90, $131.80, $75.50, $50.00.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390, opts: { scheme?: 'light' | 'dark'; es?: boolean } = {}) {
  if (opts.es) await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: opts.scheme ?? 'light' });
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const top = (page: Page) => page.locator('.main').evaluate((e) => getComputedStyle(e).backgroundImage);

test('Classic’s header is solid in the sky’s colour with readable text on every screen, in both themes; no blue top (Phase 27)', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 390, { scheme });
    await useBars(page, 'Classic'); // the solid header is Classic's
    expect(await top(page)).toBe('none');
    expect(await page.locator('.appbar').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(DAY[scheme].bg);
    for (const sel of ['.appbar-title', '.appbar .ibtn']) expect(await page.locator(sel).first().evaluate((e) => getComputedStyle(e).color)).toBe(DAY[scheme].text);
    expect(skyContrast(DAY[scheme].text, scheme)).toBeGreaterThanOrEqual(4.5);
    for (const path of ['/transactions', '/budget', '/planning', '/reports', '/settings', '/settings#accounts']) {
      await go(page, path);
      await expect(page.locator('.home11')).toHaveCount(0);
      expect(await top(page), path).toBe('none');
      const bar = () => page.locator('.appbar').evaluate((e) => getComputedStyle(e).backgroundColor);
      await expect.poll(bar, { message: path }).toMatch(/^rgb\(/); // opaque: the page scrolls under it
    }
  }
});

for (const w of [320, 390, 1440]) {
  test(`${w}px: the five budget rings show the amount left and the name; nothing overlaps or is cut, in English and Spanish`, async ({ page }) => {
    for (const es of [false, true]) {
      await sample(page, w, { es });
      const rings = page.getByTestId('home-budget-row');
      await expect(rings).toHaveCount(5);
      const amounts = await rings.locator('b').allTextContents();
      ['$333.55', '$129.90', '$131.80', '$75.50', '$50.00'].forEach((a, i) => expect(amounts[i]).toContain(a));
      await expect(rings.locator('.n').first()).toHaveText(es ? 'Supermercado' : 'Groceries');
      const parts = await rings.locator('.bud-ring, .n, b').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, cut: e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline', t: e.textContent }; }));
      const card = (await page.locator('.bud-rings').boundingBox())!;
      for (const [i, p] of parts.entries()) {
        expect(p.cut, p.t ?? '').toBe(false);
        expect(p.x).toBeGreaterThanOrEqual(card.x - 0.5); expect(p.r).toBeLessThanOrEqual(card.x + card.width + 0.5);
        for (const q of parts.slice(i + 1)) expect(p.r <= q.x + 0.5 || q.r <= p.x + 0.5 || p.b <= q.y + 0.5 || q.b <= p.y + 0.5, `${p.t} / ${q.t}`).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}

// Phase 39: the icon's disc is clear glass, so what is behind the drawing is measured on the screen, over the sky, at its worst pixel
test('category icons: at least 3:1 (a graphic) against what is really behind the drawing, in both themes and all six colours', async ({ page }) => {
  test.setTimeout(90_000);
  for (const scheme of ['light', 'dark'] as const) for (const look of ['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl']) {
    await sample(page, 390, { scheme });
    await page.evaluate((l) => { document.documentElement.dataset.look = l; }, look);
    await go(page, '/transactions');
    const icons = page.getByTestId('tx-list').locator('.cat-icon');
    await expect(icons.first()).toBeVisible();
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const ratios: number[] = [];
    for (const icon of (await icons.all()).slice(0, 8)) {
      await icon.evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.querySelector<SVGElement>('svg')!.style.setProperty('visibility', 'hidden', 'important'); });
      const { clip, color } = await icon.evaluate((e) => { const r = e.querySelector('svg')!.getBoundingClientRect(); return { clip: { x: r.x, y: r.y, width: r.width, height: r.height }, color: getComputedStyle(e.querySelector('svg')!).color }; });
      const png = (await page.screenshot({ clip })).toString('base64');
      ratios.push(await page.evaluate(async ({ png, color }) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
        const cv = document.createElement('canvas'); cv.width = image.width; cv.height = image.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true })!;
        const lum = (r: number, g: number, b: number) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const c = ctx.getImageData(0, 0, 1, 1).data, ink = lum(c[0]!, c[1]!, c[2]!);
        ctx.drawImage(image, 0, 0);
        const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let worst = Infinity;
        for (let i = 0; i < d.length; i += 4) { const u = lum(d[i]!, d[i + 1]!, d[i + 2]!); worst = Math.min(worst, (Math.max(ink, u) + 0.05) / (Math.min(ink, u) + 0.05)); }
        return Math.round(worst * 100) / 100;
      }, { png, color }));
    }
    console.log(`icons | ${scheme} ${look} | ${ratios.join(' ')}`);
    expect(ratios.length).toBeGreaterThan(5);
    for (const r of ratios) expect.soft(r, `${scheme} ${look}`).toBeGreaterThanOrEqual(3);
  }
});

test('the browser’s own bar keeps the page colour over the sample-data banner', async ({ page }) => {
  await sample(page);
  expect(await page.locator('meta[name="theme-color"]').evaluateAll((m) => m.map((e) => (e as HTMLMetaElement).content))).not.toContain('#2457D6');
});
