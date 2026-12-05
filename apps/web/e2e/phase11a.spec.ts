import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 11A in Chromium (production build, sample data, Fri, Nov 13, 2026): the Budget First foundations.
 * Phase 16 (BoardUI): light ground #F7F7F7, Dim #121212, OLED #000000; panels share one faint shadow; headline cents
 * are smaller but the same colour as the dollars; Reports is a tab on phones (and stays in the desktop sidebar).
 */
async function sample(page: Page, width: number) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('phones: five tabs (Home, Transactions, Budget, Planning, Reports) in the glass bar; Reports opens; More no longer lists it', async ({ page }) => {
  await sample(page, 390);
  const tabs = page.locator('.tabnav .tabbar .tab');
  await expect(tabs).toHaveCount(5);
  expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['Home', 'Transactions', 'Budget', 'Planning', 'Reports']);
  // Phase 18c: every tab's name is shown whole at 12 px (owner asked for smaller tab names) from 390 down to 370 (inside its tab), and nothing scrolls sideways
  for (const w of [390, 375, 370]) {
    await page.setViewportSize({ width: w, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(w);
    const shown = page.locator('.tabnav .tabbar .tab .tab-label');
    await expect(shown).toHaveCount(5);
    expect(await shown.evaluateAll((els) => els.map((e) => {
      const l = e.getBoundingClientRect(), t = e.closest('.tab')!.getBoundingClientRect();
      return e.scrollWidth <= (e as HTMLElement).offsetWidth + 0.5 && l.width > 1 && l.left >= t.left - 0.5 && l.right <= t.right + 0.5 && parseFloat(getComputedStyle(e).fontSize) === 12;
    }))).toEqual([true, true, true, true, true]);
    // the capsule's tabs stay inside it
    expect(await page.locator('.tabnav .tabbar').evaluate((bar) => { const b = bar.getBoundingClientRect(); return [...bar.querySelectorAll('.tab')].every((t) => { const r = t.getBoundingClientRect(); return r.left >= b.left - 0.5 && r.right <= b.right + 0.5; }); })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
  await tabs.nth(4).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(tabs.nth(4)).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'More' }).click();
  const more = page.getByRole('dialog');
  await expect(more).toBeVisible();
  await expect(more.getByRole('link', { name: 'Reports' })).toHaveCount(0);
});

test('desktop: Reports stays in the sidebar; the ground is #F3F5F9 with no wash; panels share one faint shadow, the blue hero its own (Phase 17)', async ({ page }) => {
  await sample(page, 1280);
  await expect(page.locator('.sidebar').getByRole('link', { name: /Reports/ })).toBeVisible();
  expect(await bodyBg(page)).toBe('rgb(243, 245, 249)'); // Phase 17 ground #F3F5F9
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toBe('none');
  const shadows = await page.locator('.card, .g11:not(.h12-hero)').evaluateAll((els) => els.map((e) => getComputedStyle(e).boxShadow)); // Phase 11B: Home's groups are .g11
  expect(shadows.length).toBeGreaterThan(0);
  for (const s of shadows) expect(s).toBe('rgba(16, 24, 40, 0.04) 0px 1px 2px 0px, rgba(16, 24, 40, 0.06) 0px 2px 8px -2px'); // Phase 17: one faint two-step shadow under every panel
  // the blue hero lifts with a soft shadow of its own blue plus an inner top highlight
  expect(await page.locator('.h12-hero').evaluate((e) => getComputedStyle(e).boxShadow)).toMatch(/^color\(srgb 0\.141176 0\.34117\d 0\.839216 \/ 0\.75\) 0px 14px 30px -14px, rgba\(255, 255, 255, 0\.14\) 0px 1px 0px 0px inset$/);
});

test('headline cents: smaller, same colour as the dollars', async ({ page }) => {
  await sample(page, 390);
  const fig = page.getByTestId('safe-to-spend');
  await expect(fig).toContainText('$2,421.42');
  const [whole, cents] = await fig.locator('.money').first().evaluate((m) => { const c = m.querySelector('.cents')!; const a = getComputedStyle(m), b = getComputedStyle(c); return [[a.color, parseFloat(a.fontSize)], [b.color, parseFloat(b.fontSize), b.opacity]] as const; });
  expect(cents[0]).toBe(whole[0]);
  expect(cents[1]).toBeLessThan(whole[1] as number);
  expect(cents[2]).toBe('1');
});

test('Settings › Dark style: Dim by default when dark; OLED is true black; Light ignores it', async ({ page }) => {
  await sample(page, 1280);
  await page.locator('.sidebar').getByRole('link', { name: /Settings/ }).click();
  const theme = page.getByRole('group', { name: 'Theme' });
  const style = page.getByRole('group', { name: 'Dark style' });
  await expect(style.getByRole('button', { name: 'Dim' })).toHaveAttribute('aria-pressed', 'true');
  await theme.getByRole('button', { name: 'Dark' }).click();
  await expect.poll(() => bodyBg(page)).toBe('rgb(12, 15, 21)'); // Phase 17 Dim #0C0F15
  await style.getByRole('button', { name: 'OLED' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-dark-style', 'oled');
  await expect.poll(() => bodyBg(page)).toBe('rgb(0, 0, 0)'); // OLED #000000
  // OLED groups carry a hairline so they stay distinct on black (Phase 17: a 1 px #1E2530 border, was an inset shadow)
  expect(await page.locator('.card').first().evaluate((e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderTopStyle, getComputedStyle(e).borderTopColor])).toEqual(['1px', 'solid', 'rgb(30, 37, 48)']);
  await theme.getByRole('button', { name: 'Light' }).click();
  await expect.poll(() => bodyBg(page)).toBe('rgb(243, 245, 249)'); // OLED only applies while dark (Phase 17 light ground #F3F5F9)
  await style.getByRole('button', { name: 'Dim' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-dark-style', /.+/);
});

test('System theme: the phone or computer in dark mode gets Dim, or OLED when chosen', async ({ page }) => {
  await sample(page, 1280);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => bodyBg(page)).toBe('rgb(12, 15, 21)'); // Phase 17 Dim #0C0F15
  await page.locator('.sidebar').getByRole('link', { name: /Settings/ }).click();
  await page.getByRole('group', { name: 'Dark style' }).getByRole('button', { name: 'OLED' }).click();
  await expect.poll(() => bodyBg(page)).toBe('rgb(0, 0, 0)');
});
