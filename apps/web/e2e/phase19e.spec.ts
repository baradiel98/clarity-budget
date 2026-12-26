import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 19e: the net worth change as a chip with an arrow (owner chose it from the LazyInterface "Orchard" reference).
 * Sample data, today Nov 13, 2026: net worth $65,167.82 (phase19a.spec.ts), up since Oct 14.
 * Phase 19a rule (unchanged here): the trend starts at the latest date every item has a value for, so a new asset valued
 * only today leaves no trend yet; the chip then goes back to the plain line. Total: 65,167.82 + 500.00 = $65,667.82.
 */
async function sample(page: Page, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await page.evaluate(() => { history.pushState({}, '', '/net-worth'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByTestId('nw-total')).toHaveText('$65,167.82');
}
/** WCAG contrast of the chip's text on its own background (the background is a tint over the white panel). */
const chipContrast = (page: Page) => page.getByTestId('nw-change').evaluate((el) => {
  const cv = document.createElement('canvas').getContext('2d')!;
  const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#fff'; cv.fillRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  // the chip is a tint over what is really behind it: the nearest painted ancestor (Phase 23: the page itself)
  let host: Element | null = el.parentElement;
  while (host && /rgba\(.*, 0\)$/.test(getComputedStyle(host).backgroundColor)) host = host.parentElement;
  if (!host) throw new Error('nothing painted behind the chip');
  const panel = rgba(getComputedStyle(host).backgroundColor);
  cv.fillStyle = `rgb(${panel.join(',')})`; cv.fillRect(0, 0, 1, 1); cv.fillStyle = getComputedStyle(el).backgroundColor; cv.fillRect(0, 0, 1, 1);
  const bg = [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3);
  const fg = rgba(getComputedStyle(el).color);
  const L = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
  const [a, b] = [L(fg), L(bg)].sort((x, y) => y - x);
  return (a! + 0.05) / (b! + 0.05);
});

test('an up chip with an arrow under the total; the words say it, readable (≥ 4.5:1)', async ({ page }) => {
  await sample(page);
  const chip = page.getByTestId('nw-change');
  await expect(chip).toHaveAttribute('data-dir', 'up');
  await expect(chip).toHaveText(/^Up \$[\d,]+\.\d\d since Oct 14$/);
  await expect(chip.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  expect(await chipContrast(page)).toBeGreaterThanOrEqual(4.5);
  // right under the total
  const [t, c] = await Promise.all([page.getByTestId('nw-total').boundingBox(), chip.boundingBox()]);
  expect(c!.y).toBeGreaterThan(t!.y + t!.height - 1);
  expect(c!.y - (t!.y + t!.height)).toBeLessThan(24);

  await page.getByTestId('nw-add').click();
  const d = page.getByRole('dialog');
  await d.getByTestId('nw-kind').selectOption('vehicle');
  await d.getByTestId('nw-name').fill('Bike');
  await d.getByTestId('nw-value').fill('500');
  await d.getByTestId('nw-save').click();
  await expect(d).toHaveCount(0);
  await expect(page.getByTestId('nw-total')).toHaveText('$65,667.82'); // 65,167.82 + 500.00
  await expect(chip).toHaveText('Your trend starts once your values cover more than one day.');
  await expect(chip).not.toHaveAttribute('data-dir');
  await expect(chip.locator('svg')).toHaveCount(0);
});

test('dark (Dim): the chip stays readable', async ({ page }) => {
  await sample(page, 'dark');
  await expect(page.getByTestId('nw-change')).toHaveAttribute('data-dir', 'up');
  expect(await chipContrast(page)).toBeGreaterThanOrEqual(4.5);
});
