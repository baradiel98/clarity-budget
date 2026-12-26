import { expect, test, type Page } from '@playwright/test';
import { DAY, section, startOver } from './helpers';

/**
 * Phase 11A in Chromium (production build, sample data, Fri, Nov 13, 2026): the Budget First foundations.
 * Phase 16 (BoardUI): light ground #F7F7F7, Dim #121212, OLED #000000; panels share one faint shadow; headline cents
 * are smaller but the same colour as the dollars; Reports is a tab on phones (and stays in the desktop sidebar).
 */
async function sample(page: Page, width: number) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await startOver(page);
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

test('desktop: Reports stays in the sidebar; the ground is the sky (Phase 27); every section is glass, Safe to Spend is on the sky itself', async ({ page }) => {
  await sample(page, 1280);
  await expect(page.locator('.sidebar').getByRole('link', { name: /Reports/ })).toBeVisible();
  expect(await bodyBg(page)).toBe(DAY.light.bg);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toBe('none');
  const boxes = await page.locator('.card, .g11').evaluateAll((els) => els.map((e) => { const c = getComputedStyle(e); return [c.boxShadow, e.matches('.h12-hero') ? 'hero' : c.backgroundImage, c.borderTopLeftRadius]; }));
  expect(boxes.length).toBeGreaterThan(3);
  expect(boxes.filter(([, b]) => b === 'hero')).toHaveLength(1);
  for (const [sh, b, r] of boxes) { if (b === 'hero') expect([sh, r]).toEqual(['none', '0px']); else { expect(sh).not.toBe('none'); expect(r).toBe('26px'); expect(b).toBe(DAY.light.glass); } }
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
  await section(page, 'Preferences');
  const theme = page.getByRole('group', { name: 'Theme' });
  const style = page.getByRole('group', { name: 'Dark style' });
  await expect(style.getByRole('button', { name: 'Dim' })).toHaveAttribute('aria-pressed', 'true');
  await theme.getByRole('button', { name: 'Dark' }).click();
  await expect.poll(() => bodyBg(page)).toBe(DAY.dark.bg);
  await style.getByRole('button', { name: 'OLED' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-dark-style', 'oled');
  await expect.poll(() => bodyBg(page)).toBe('rgb(0, 0, 0)'); // OLED #000000
  expect(await page.locator('.card').first().evaluate((e) => [getComputedStyle(e).backgroundImage, getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderTopColor])).toEqual(['linear-gradient(155deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.05))', '1px', 'rgba(255, 255, 255, 0.14)']); // white glass over a fainter sky (Phase 61: Dim's is the sky's own dark)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-border').trim().toLowerCase())).toBe('#ffffff21');
  await theme.getByRole('button', { name: 'Light' }).click();
  await expect.poll(() => bodyBg(page)).toBe(DAY.light.bg); // OLED only applies while dark
  await style.getByRole('button', { name: 'Dim' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-dark-style', /.+/);
});

test('System theme: the phone or computer in dark mode gets Dim, or OLED when chosen', async ({ page }) => {
  await sample(page, 1280);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => bodyBg(page)).toBe(DAY.dark.bg);
  await page.locator('.sidebar').getByRole('link', { name: /Settings/ }).click();
  await section(page, 'Preferences');
  await page.getByRole('group', { name: 'Dark style' }).getByRole('button', { name: 'OLED' }).click();
  await expect.poll(() => bodyBg(page)).toBe('rgb(0, 0, 0)');
});
