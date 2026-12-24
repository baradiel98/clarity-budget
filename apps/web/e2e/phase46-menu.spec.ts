import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard } from './helpers';

/** Phase 46: what ☰ opens on phones: the sky, out of the button itself. */
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-11-13T10:00:00')); });
const sample = async (page: Page, width: number, height: number, es = false) => {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.getByRole('button', { name: es ? 'Explorar datos de ejemplo' : 'Explore sample data' }).click();
};
const mid = async (l: ReturnType<Page['locator']>) => { const b = (await l.boundingBox())!; return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
const still = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => null))));

test('it opens out of the button, ✕ lies where ☰ was, and it closes to the button; no box at the bottom', async ({ page }) => {
  await sample(page, 390, 844);
  const more = page.getByRole('button', { name: 'More', exact: true }), at = await mid(more);
  await more.click();
  const menu = page.getByRole('dialog', { name: 'More' });
  await expect(menu).toBeFocused(); // its name is read first
  await still(page);
  expect(await mid(menu.getByRole('button', { name: 'Close' }))).toEqual(at);
  expect(await menu.evaluate((e) => getComputedStyle(e).clipPath)).toMatch(new RegExp(` at ${at[0]}px ${at[1]}px\\)$`));
  expect(await menu.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('link', { name: 'Net worth' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('the sun holds the same total as the Net worth page, and opens it', async ({ page }) => {
  await sample(page, 390, 844);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByTestId('more-net-worth')).toHaveText('$65,167.82');
  await page.getByRole('dialog').getByRole('link', { name: 'Net worth' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('nw-total')).toHaveText('$65,167.82');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Net worth' })).toHaveAttribute('aria-current', 'page');
});

test('the button knows where it is without focus (Safari), and in Solid bars, where ☰ is on the right', async ({ page }) => {
  await sample(page, 390, 844);
  await page.evaluate(() => { history.pushState({}, '', '/settings/appearance'); dispatchEvent(new PopStateEvent('popstate')); document.documentElement.dataset.bars = 'classic'; });
  const more = page.getByRole('button', { name: 'More', exact: true }), at = await mid(more);
  await more.evaluate((e: HTMLElement) => { (document.activeElement as HTMLElement | null)?.blur(); e.click(); });
  await still(page);
  expect(await mid(page.getByRole('button', { name: 'Close' }))).toEqual(at);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(more).toBeFocused();
});

for (const [w, h] of [[390, 664], [375, 667], [320, 568]] as const) {
  test(`${w}×${h} in Spanish: every place is there, nothing is cut or too small to tap`, async ({ browser }) => {
    const page = await (await browser.newContext({ locale: 'es-419', hasTouch: true, colorScheme: 'dark' })).newPage();
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
    await sample(page, w, h, true);
    await page.getByRole('button', { name: 'Más', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Más' });
    await still(page);
    await expect(menu.getByRole('link')).toHaveText([/^Patrimonio neto/, 'Análisis', 'Pregúntale a Clarity', 'Clarity Capture', 'Importar estado de cuenta', 'Ajustes', 'Centro de privacidad']);
    const bad = await menu.evaluate((m) => [...m.querySelectorAll<HTMLElement>('a, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || [...e.querySelectorAll<HTMLElement>('span')].some((s) => { const q = s.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 || parseFloat(getComputedStyle(s).fontSize) < 13; }); }).map((e) => e.textContent));
    expect(bad).toEqual([]);
    const total = (await page.getByTestId('more-net-worth').boundingBox())!, ground = (await menu.getByRole('link', { name: 'Análisis' }).boundingBox())!;
    expect(total.y + total.height).toBeLessThan(ground.y - 16);
    if (h > 600) expect(await menu.locator('.sm-scroll').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
    await page.context().close();
  });
}

test('Reduce Motion: it fades; nothing slides, grows or rises', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sample(page, 390, 844);
  const seen = page.evaluate(() => new Promise<string[]>((r) => { const got = new Set<string>(); document.addEventListener('transitionrun', (e) => { if ((e.target as Element).closest('.skymenu')) got.add(e.propertyName); }, true); setTimeout(() => r([...got]), 900); }));
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'More' });
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((e) => getComputedStyle(e).clipPath)).toBe('none');
  expect((await seen).filter((p) => /clip-path|translate|scale|transform/.test(p))).toEqual([]);
});

test('a real workspace: Lock is beside Settings and locks; the total is the balance just entered', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'More' });
  await expect(page.getByTestId('more-net-worth')).toHaveText('$1,200.00');
  await still(page);
  const [set, lock] = [(await menu.getByRole('link', { name: 'Settings' }).boundingBox())!, (await menu.getByRole('button', { name: 'Lock' }).boundingBox())!];
  expect(lock.y).toBe(set.y);
  if (process.env.MENU_SHOT) await page.screenshot({ path: process.env.MENU_SHOT });
  await menu.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible();
  await expect(menu).toHaveCount(0);
});
