import { expect, test, type Page } from '@playwright/test';
import { breath, startOver } from './helpers';

/**
 * Phase 35 in Chromium (production build, sample data, Fri, Nov 13, 2026): the spending ring answers a tap.
 * November's purchases are $1,723.73. Clockwise from the top: Rent $1,450.00 = 302.8°, Groceries $116.45 = 24.3° (to 327.2°),
 * Dining out 10.5° (337.6°), Transport 10.1° (347.7°), Shopping $24.50 = 5.1° (352.8°), the other two $34.48 = 7.2° (360°).
 */
async function budget(page: Page, width: number, language = 'en') {
  await page.addInitScript((l) => localStorage.setItem('clarity.language', l), language);
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 844 });
  await startOver(page);
  await page.goto('/');
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.evaluate(() => { history.pushState({}, '', '/budget'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.mouse.move(2, 2); // the click left the mouse where the ring is about to be, and a mouse over it shows a category
  await page.getByTestId('ring').evaluate((e) => e.scrollIntoView({ block: 'center' }));
}
/** A point of the ring, `deg` clockwise from the top, at `r` of its radius (0.85: the middle of the band). */
async function at(page: Page, deg: number, r = 0.85) {
  const b = (await page.getByTestId('ring').boundingBox())!;
  return [b.x + (b.width / 2) * (1 + Math.sin((deg * Math.PI) / 180) * r), b.y + (b.height / 2) * (1 - Math.cos((deg * Math.PI) / 180) * r)] as const;
}

test.describe('by touch', () => {
  test.use({ hasTouch: true });
  test('a colour shows its category in the centre; the same again, or the centre, brings the total back', async ({ page }) => {
    await budget(page, 390);
    const pick = page.getByTestId('ring-pick'), total = page.getByTestId('ring-total');
    const tap = async (deg: number, r?: number) => page.touchscreen.tap(...(await at(page, deg, r)));
    await expect(total).toHaveText('$1,723.73');
    await tap(315);
    await expect(pick).toHaveText('Groceries$116.457% of purchases');
    await expect(total).toHaveCount(0);
    await expect(page.getByTestId('ring-cat_groceries')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ring-seg[data-dim]')).toHaveCount(5); // the other five step back
    await tap(100);
    await expect(pick).toContainText('Rent & mortgage$1,450.0084%');
    await tap(100);
    await expect(total).toHaveText('$1,723.73');
    // the thinnest piece (5°, 9 px wide) and the grey part can be hit
    await tap(350);
    await expect(pick).toContainText('Shopping$24.50');
    await tap(357);
    await expect(pick).toContainText('2 more categories$34.48');
    await tap(0, 0);
    await expect(total).toHaveText('$1,723.73');
    await expect(page.locator('.ring-seg[data-dim]')).toHaveCount(0);
  });

  test('a row does the same; the choice stays on a tab that has the category, and gives way to the total on one that does not', async ({ page }) => {
    await budget(page, 390);
    const pick = page.getByTestId('ring-pick');
    await page.getByTestId('ring-cat_groceries').tap();
    await expect(pick).toContainText('Groceries$116.45');
    await page.getByTestId('ring-tab-planned').tap();
    await expect(pick).toHaveText('Groceries$450.0047% of the budget');
    await page.getByTestId('ring-tab-spent').tap();
    await page.getByTestId('ring-cat_housing').tap();
    await expect(pick).toContainText('Rent & mortgage');
    await page.getByTestId('ring-tab-planned').tap(); // rent has no budget
    await expect(page.getByTestId('ring-total')).toHaveText('$960.00');
    // one of the smallest: its own figures, in the grey part
    await page.getByTestId('ring-tab-spent').tap();
    await page.locator('.ring-more > summary').tap();
    await breath(page); // what has just opened under the finger is read first (lib/clickThrough.ts)
    await page.getByTestId('ring-cat_health').tap();
    await expect(pick).toContainText('Health$18.99');
    await expect(page.locator('.ring-seg:not([data-dim])')).toHaveCount(1);
  });

  test('Spanish on the smallest phone: nothing cut or wider than the page', async ({ page }) => {
    await budget(page, 320, 'es');
    await page.touchscreen.tap(...(await at(page, 100)));
    await expect(page.getByTestId('ring-pick')).toHaveText('Renta e hipoteca$1,450.0084% de las compras');
    await expect(page.getByTestId('spending-ring')).toContainText('Toca un color o una categoría para verla en el centro.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // the words stay inside the ring's hole
    const [hole, words] = await page.evaluate(() => { const w = (s: string) => document.querySelector(s)!.getBoundingClientRect().width; return [w('.ring-wrap') * 0.67, Math.max(...[...document.querySelectorAll('.ring-mid > *')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; }))]; });
    expect(words!).toBeLessThan(hole!);
  });
});

test('with a mouse it shows on the way over and goes when it leaves; a click keeps it; the keyboard works the rows', async ({ page }) => {
  await budget(page, 1280);
  const pick = page.getByTestId('ring-pick'), total = page.getByTestId('ring-total');
  await page.mouse.move(...(await at(page, 315)));
  await expect(pick).toContainText('Groceries');
  await page.mouse.move(5, 5);
  await expect(total).toBeVisible();
  await page.mouse.click(...(await at(page, 315)));
  await page.mouse.move(5, 5);
  await expect(pick).toContainText('Groceries');
  await page.getByTestId('ring-cat_dining').focus();
  await page.keyboard.press('Enter');
  await expect(pick).toContainText('Dining out$50.10');
  await page.keyboard.press('Enter');
  await expect(total).toHaveText('$1,723.73');
});
