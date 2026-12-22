import { expect, test, type Page } from '@playwright/test';
import { useLiquid } from './helpers';

/**
 * Phase 17 ("Statement" direction): the Safe to Spend card (white since Phase 24), the Liquid Glass menu tier on More, quiet Budget
 * inputs, category dots, and motion that never waits under reduced motion.
 * Hand-checked values: hero #2457D6 → #1A44B5; white on #2457D6 = 6.2:1; 86 % white on #2457D6 composites to about
 * rgb(224, 231, 249) = 5.0:1; the light surface #FFFFFF at 55 % is rgba(255, 255, 255, 0.55).
 */
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
async function go(page: Page, path: string) {
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
}
/** WCAG contrast of an rgb()/rgba() colour composited over an opaque rgb background. */
function contrast(fg: string, bg: [number, number, number]): number {
  const [r, g, b, a = 1] = fg.match(/[\d.]+/g)!.map(Number) as [number, number, number, number?];
  const mix = [r, g, b].map((c, i) => c * a + bg[i]! * (1 - a));
  const lum = (rgb: number[]) => rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

test('the Safe to Spend hero: every line of text on the white card stays ≥ 4.5:1', async ({ page }) => {
  await sample(page);
  const hero = page.getByTestId('sts-group');
  const colours = await hero.evaluate((e) => [...e.querySelectorAll('*')]
    .filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) && !n.closest('button, .h12-perday'))
    .map((n) => getComputedStyle(n).color));
  expect(colours.length).toBeGreaterThan(3);
  for (const c of new Set(colours)) expect(contrast(c, [255, 255, 255]), c).toBeGreaterThanOrEqual(4.5);
});

test('More is the Liquid Glass menu tier (heavy blur, 55 % wash) and turns solid under more contrast', async ({ page }) => {
  await sample(page);
  await page.locator('.appbar').getByRole('button', { name: 'More' }).click();
  const dlg = page.locator('.dialog:has(.more-list)');
  await expect(dlg).toBeVisible();
  const look = () => dlg.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).backdropFilter]);
  expect(await look()).toEqual(['color(srgb 1 1 1 / 0.55)', 'blur(22px) saturate(1.6)']);
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(look).toEqual(['rgb(255, 255, 255)', 'none']);
  // form dialogs stay solid (readability first)
  await page.keyboard.press('Escape');
  await page.emulateMedia({ contrast: 'no-preference' });
  await page.locator('.appbar').getByRole('button', { name: 'Add Transaction' }).click();
  const add = page.getByRole('dialog', { name: 'Add Transaction' });
  await expect(add).toBeVisible();
  expect(await add.evaluate((e) => getComputedStyle(e.closest('.dialog') ?? e).backdropFilter)).toBe('none');
});

test('phone top bar (Phase 19d Liquid): the round menu button and the Ask/Capture pill are glass with refraction attached (Chromium)', async ({ page }) => {
  await sample(page);
  await useLiquid(page);
  await expect(page.locator('.appbar .ibtn')).toHaveCount(3);
  const surfaces = page.locator('.appbar .lg-surface');
  await expect(surfaces).toHaveCount(2);
  await expect.poll(() => surfaces.evaluateAll((els) => els.map((e) => /^url\("#liquid-glass-\d+"\)/.test(getComputedStyle(e).backdropFilter)))).toEqual([true, true]);
  expect(await surfaces.first().evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
  // the buttons inside the pill carry no glass of their own
  expect(await page.locator('.appbar-pill .ibtn').evaluateAll((els) => els.map((e) => getComputedStyle(e).backdropFilter))).toEqual(['none', 'none']);
});

test('Budget amounts are quiet until used: no box at rest, an accent border on focus; the value is unchanged by focus', async ({ page }) => {
  await sample(page, 1440);
  await go(page, '/budget');
  const input = page.getByLabel('Monthly budget for Groceries');
  await expect(input).toHaveValue('450.00');
  expect(await input.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopColor])).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  await input.focus();
  await expect.poll(() => input.evaluate((e) => getComputedStyle(e).borderTopColor)).toBe('rgb(36, 87, 214)');
  await expect(input).toHaveValue('450.00');
});

test('categories read as a dot and the name; the dot keeps the category colour', async ({ page }) => {
  await sample(page, 1440);
  await go(page, '/transactions');
  const cell = page.locator('table.data td.col-cat .h12-pill').filter({ hasText: 'Groceries' }).first();
  await expect(cell).toBeVisible();
  expect(await cell.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).paddingLeft])).toEqual(['rgba(0, 0, 0, 0)', '0px']);
  expect(await cell.evaluate((e) => getComputedStyle(e, '::before').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('motion: charts draw in once with motion allowed; none of it under reduced motion; screens never fade under reduced motion', async ({ page }) => {
  await sample(page, 1440);
  await go(page, '/budget');
  const line = page.locator('svg .draw-in').first();
  await expect(line).toBeVisible();
  expect(await line.evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  expect(await page.locator('.main-inner').evaluate((e) => e.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await go(page, '/planning');
  await go(page, '/budget');
  await expect.poll(() => page.locator('svg .draw-in').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('clarity-draw');
});

test('shorter copy keeps the qualifications: sample data is labelled; Reports still says what Spending means', async ({ page }) => {
  await sample(page);
  await expect(page.locator('.demo-banner')).toContainText('Sample data. Nothing is saved.');
  await go(page, '/reports');
  await expect(page.locator('.page-head')).toContainText('Spending is purchases minus refunds. Transfers between your accounts are never counted.');
});

test('phone bar (Phase 18c, owner: names on all tabs): every tab shows its icon with its name under it; the lens holds the current tab with ≥ 12 px either side of the name', async ({ page }) => {
  for (const w of [375, 430]) {
    await sample(page, w);
    const bar = page.locator('.tabnav .tabbar');
    for (const [name, path] of [['Home', '/'], ['Transactions', '/transactions'], ['Budget', '/budget'], ['Planning', '/planning'], ['Reports', '/reports']] as const) {
      await go(page, path);
      await expect(bar.locator('.tab[aria-current="page"]')).toHaveAttribute('aria-label', name);
      const fit = () => bar.evaluate((b) => {
        const lens = b.querySelector('.tab-lens')!.getBoundingClientRect(), bar = b.getBoundingClientRect();
        const cur = b.querySelector('.tab[aria-current="page"]')!;
        const icon = cur.querySelector('svg')!.getBoundingClientRect(), label = cur.querySelector('.tab-label')!.getBoundingClientRect();
        return { left: Math.round(label.left - lens.left), right: Math.round(lens.right - label.right), inBar: lens.left >= bar.left - 0.5 && lens.right <= bar.right + 0.5,
          iconInLens: icon.left >= lens.left && icon.right <= lens.right && icon.top >= lens.top - 0.5,
          stacked: label.top >= icon.bottom - 0.5 && Math.abs((label.left + label.right) / 2 - (icon.left + icon.right) / 2) < 1.5 };
      });
      await expect.poll(async () => { const f = await fit(); return f.left >= 12 && f.right >= 12 && f.inBar && f.iconInLens && f.stacked; }, { message: `${name} at ${w}px` }).toBe(true);
    }
    // every tab has its name (shown and for assistive tech) and stays a 44 px target
    for (const t of await bar.locator('.tab').all()) { const r = (await t.boundingBox())!; expect(r.width).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44); }
    await expect(page.getByRole('navigation', { name: 'Main (compact)' }).getByRole('link', { name: 'Budget' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
});
