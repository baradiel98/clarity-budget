import { expect, test, type Locator, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard } from './helpers';

/** Phase 31: one way for things to open, close and leave a list; at once with reduced motion; nothing left clipped. */
const go = (page: Page, to: string) => page.evaluate((t) => { history.pushState({}, '', t); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to);
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.goto('/');
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/** Presses the button and samples, frame by frame, how tall what it controls is, until it has rested. */
const heights = (button: Locator, content: string) => button.evaluate(async (b, sel) => {
  const seen: number[] = [];
  (b as HTMLElement).click();
  for (const t0 = performance.now(); performance.now() - t0 < 900;) {
    await new Promise((r) => requestAnimationFrame(r));
    const box = document.querySelector(sel)?.parentElement;
    seen.push(box ? Math.round(box.getBoundingClientRect().height) : 0);
  }
  return seen;
}, content);

test('Paid this month opens and closes through the heights between, and rests unclipped', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await sample(page);
  await go(page, '/planning');
  const b = page.getByTestId('paid-toggle');
  await expect(b).toBeVisible();
  const up = await heights(b, '#paid-list'), full = up.at(-1)!;
  expect(full).toBeGreaterThan(40);
  expect(up.filter((h) => h > 0 && h < full).length).toBeGreaterThan(2);
  expect([...up].sort((a, z) => a - z)).toEqual(up); // it only ever grows
  expect(await page.locator('#paid-list').evaluate((e) => getComputedStyle(e.parentElement!).overflow)).toBe('visible');
  await b.focus();
  const down = await heights(b, '#paid-list');
  await expect(b).toBeFocused(); // the keyboard stays on it
  expect(down.filter((h) => h > 0 && h < full).length).toBeGreaterThan(2);
  expect(down.at(-1)).toBe(0);
  await expect(page.locator('#paid-list')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('reduced motion: open or closed at once, never in between', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sample(page);
  await go(page, '/planning');
  const b = page.getByTestId('paid-toggle');
  const up = await heights(b, '#paid-list'), full = up.at(-1)!;
  expect(full).toBeGreaterThan(40);
  expect(up.filter((h) => h > 0 && h < full)).toEqual([]);
  const down = await heights(b, '#paid-list');
  expect(down.filter((h) => h > 0 && h < full)).toEqual([]);
  expect(down.at(-1)).toBe(0);
});

for (const width of [320, 390]) test(`phone ${width}: Planning's lists open in place without widening the page`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await sample(page);
  await go(page, '/planning');
  for (const id of ['plan-fold-bills', 'tl-more', 'paydays-more']) {
    const b = page.getByTestId(id);
    if (!(await b.count())) { expect(id).toBe('paydays-more'); continue; }
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // the first row that was hidden keeps the line above it
    const lines = await page.locator('.tl-day').evaluateAll((d) => new Set(d.map((e) => getComputedStyle(e).borderTopWidth)).size);
    expect(lines).toBe(1);
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'false');
  }
});

test('To review: a confirmed row closes up, out of reach, while the keyboard goes to the next one', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await go(page, '/import');
  await page.getByTestId('import-file').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from("Date,Description,Amount\n09/03/2026,TRADER JOE'S #552,-64.12\n09/02/2026,BEST BUY 118,-20.00\n") });
  await page.getByTestId('date-format').selectOption('MM/DD/YYYY');
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await page.getByTestId('import-review-categories').click();
  await expect(page.getByTestId('review-row')).toHaveCount(2);
  const seen = await page.evaluate(async () => {
    const row = document.querySelector<HTMLElement>('[data-testid=review-row]')!, full = row.getBoundingClientRect().height, out: { h: number; inert: boolean }[] = [];
    row.querySelector<HTMLElement>('[data-confirm]')!.click();
    for (const t0 = performance.now(); performance.now() - t0 < 1500 && row.isConnected;) { await new Promise((r) => requestAnimationFrame(r)); const h = row.getBoundingClientRect().height; if (h > 0 && h < full - 1) out.push({ h, inert: row.inert }); }
    return { out, gone: !row.isConnected };
  });
  expect(seen.gone).toBe(true);
  expect(seen.out.length).toBeGreaterThan(2);
  expect(seen.out.every((x) => x.inert)).toBe(true);
  await expect(page.getByTestId('review-row')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-confirm') && !document.activeElement.closest('[inert]'))).toBe(true);
});
