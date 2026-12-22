import { expect, test, type Page } from '@playwright/test';

/** Phase 29: the starter page, Reports' weeks and Budget's ring. Sample data, Friday Nov 13, 2026. */
const open = async (page: Page) => { await page.clock.setFixedTime(new Date('2026-11-13T10:00:00')); await page.goto('/'); await expect(page.getByTestId('welcome-preview')).toContainText('$2,421.42'); };
const go = (page: Page, url: string) => page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, url);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const WIDTHS = [375, 390, 430, 768, 1024, 1440];

/** WCAG contrast of an element's text on its own background colour. */
const contrast = (page: Page, name: string) => page.getByRole('button', { name }).evaluate((e) => {
  const lum = (c: string) => { const [r, g, b] = c.match(/[\d.]+/g)!.map((n) => { const v = Number(n) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const s = getComputedStyle(e), [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x);
  return (a! + 0.05) / (b! + 0.05);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the starter page (${scheme}): one blue button on the first screen, at every width`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await open(page);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 768 ? 667 : 900 });
      await expect.poll(() => sideways(page), `resized to ${w}`).toBe(0); // for one frame after a resize the old column width is still reported
      for (const name of ['Get started', 'Explore sample data', 'Restore a backup']) {
        const b = (await page.getByRole('button', { name }).boundingBox())!;
        expect(b.y + b.height, `${name} at ${w}`).toBeLessThanOrEqual(w < 768 ? 667 : 900);
        expect(b.height, name).toBeGreaterThanOrEqual(44);
      }
    }
    expect(await page.getByRole('button', { name: 'Get started' }).evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(37, 89, 219)');
    expect(await contrast(page, 'Get started')).toBeGreaterThanOrEqual(4.5);
  });
}

test('the starter page opened at each width: never wider than the window', async ({ page }) => {
  for (const w of [320, ...WIDTHS]) {
    await page.setViewportSize({ width: w, height: 800 });
    await open(page);
    expect(await sideways(page), `opened at ${w}`).toBe(0);
  }
});

test('the starter page: keyboard order, how data stays private, and the preview is labelled sample data and saves nothing', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Understand your money. Privately.');
  const pre = page.getByTestId('welcome-preview');
  await expect(pre).toContainText('Sample data');
  for (const name of ['Get started', 'Explore sample data', 'Restore a backup']) { await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name })).toBeFocused(); }
  await page.keyboard.press('Tab');
  const more = page.getByTestId('welcome-privacy');
  await expect(more.getByText('There is no server holding your finances.')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(more.getByText('There is no server holding your finances.')).toBeVisible();
  await expect(more).toContainText('Your data lives only on this device.');
  // the preview's sun is the same slider as on Home
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(pre.getByTestId('sun')).toHaveAttribute('data-day', '1');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible(); // still no workspace
});

test('the starter page: each button goes where it did', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.locator('input[type="password"]').first()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose backup file' }).click();
  await picker;
  await page.reload();
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42'); // the same figure as the preview
});

test('Reports and Budget: nothing collides or runs out of its panel at any width; a category keeps its colour across tabs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  for (const [url, id, row, cells] of [['/reports', 'report-by-week', '.wkb li', ['.wkb-day', '.wkb-bars']], ['/budget', 'spending-ring', '.ring-list:not(details *) .ring-row', ['.ring-dot', '.ring-name', '.ring-pct', '.ring-amt']]] as const) {
    await go(page, url);
    const box = page.getByTestId(id);
    await expect(box).toBeVisible();
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await expect.poll(() => sideways(page), `${url} ${w}`).toBe(0); // the pace chart measures itself again just after a resize
      const bad = await box.evaluate((e, [r, c]) => { const p = e.getBoundingClientRect(); return [...e.querySelectorAll(r)].filter((x) => { const q = c.map((k) => x.querySelector(k)!.getBoundingClientRect()); const out = [...x.querySelectorAll('.num')].some((n) => n.getBoundingClientRect().right > p.right); return out || q.some((k, i) => i > 0 && k.left < q[i - 1]!.right - 0.5); }).map((x) => x.textContent); }, [row, [...cells]] as [string, string[]]);
      expect(bad, `${url} ${w}`).toEqual([]);
    }
  }
  const dot = () => page.getByTestId('ring-cat_groceries').locator('.ring-dot').evaluate((e) => getComputedStyle(e).backgroundColor);
  const spent = await dot();
  await page.getByTestId('ring-tab-planned').click();
  await expect(page.getByTestId('ring-total')).toHaveText('$960.00');
  expect(await dot()).toBe(spent);
});
