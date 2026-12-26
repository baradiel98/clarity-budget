import { expect, test, type Page } from './test';
import { fresh, onboard, toDashboard, startOver } from './helpers';

/** Phase 46: what ☰ opens on phones: the sky, out of the button itself. */
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-11-13T10:00:00')); });
const sample = async (page: Page, width: number, height: number, es = false) => {
  await page.setViewportSize({ width, height });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: es ? 'Explorar datos de ejemplo' : 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible(); // Phase 64: ☰ comes with Home; a test that taps it from inside the page does not wait for it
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

test('one gesture: the sun rises from behind the horizon, the tiles follow in order, ☰ turns into ✕; closed early, it turns back without a jump', async ({ page }) => {
  await sample(page, 390, 844);
  /** Every frame from the tap until all has settled. The menu's own clock is read, not the machine's: `early` puts it 150 ms in and closes it there. */
  const film = (early: boolean) => page.evaluate((early) => new Promise<{ length: number; frames: { sun: number; tiles: number[]; line: string }[] }>((done) => {
    const frames: { sun: number; tiles: number[]; line: string }[] = [];
    let length = 0;
    const f = () => {
      const m = document.querySelector('.skymenu');
      if (!m) { done({ length, frames }); return; }
      const read = () => frames.push({ sun: m.querySelector('.sm-orb')!.getBoundingClientRect().top, tiles: [...m.querySelectorAll('.sm-tools > a, .sm-foot')].map((e) => Number(getComputedStyle(e).opacity)), line: getComputedStyle(m.querySelector('.sm-x svg')!).transform });
      const moving = m.getAnimations({ subtree: true }).filter((x) => x instanceof CSSTransition);
      if (!length) moving.forEach((x) => { x.currentTime = 0; }); // from its very start, however late this frame is
      read();
      if (!length) {
        length = Math.max(...moving.map((x) => Number(x.effect!.getComputedTiming().endTime)));
        if (early) { moving.forEach((x) => { x.currentTime = 150; }); read(); document.querySelector<HTMLElement>('.skymenu .dlg-close')!.click(); }
      } else if (!early && moving.length === 0) { done({ length, frames }); return; }
      requestAnimationFrame(f);
    };
    // the moment it is on the page, before it is drawn
    new MutationObserver((_, o) => { if (document.querySelector('.skymenu')) { o.disconnect(); f(); } }).observe(document.body, { childList: true, subtree: true });
    document.querySelector<HTMLElement>('.appbar-menu')!.click();
  }), early);

  const { length, frames: rise } = await film(false), first = rise[0]!, end = rise.at(-1)!;
  expect(length).toBeGreaterThan(300);
  expect(length).toBeLessThanOrEqual(900); // the glow is the last to settle
  expect(first.sun).toBeGreaterThan(end.sun + 200); // most of it is under the horizon at first
  expect(rise.every((x, i) => i === 0 || x.sun <= rise[i - 1]!.sun + 0.5)).toBe(true); // only ever up
  expect(rise.every((x) => x.tiles.every((o, i) => i === 0 || o <= x.tiles[i - 1]! + 0.01))).toBe(true); // never out of order
  expect(first.tiles).toEqual([0, 0, 0, 0, 0]);
  expect(end.tiles).toEqual([1, 1, 1, 1, 1]);
  expect(end.line).not.toBe(first.line);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const early = (await film(true)).frames.slice(1); // from where it was when it was closed
  expect(early[0]!.sun).toBeGreaterThan(end.sun + 5); // not up yet
  expect(early[0]!.sun).toBeLessThan(first.sun - 5);
  expect(early.every((x, k) => k === 0 || x.sun >= early[k - 1]!.sun - 0.5)).toBe(true); // it only goes down from there
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('nothing has to be waited for: a tile tapped while it is still coming up opens its page', async ({ page }) => {
  await sample(page, 390, 844);
  // 160 ms in by the menu's own clock, and held there while it is tapped
  const { opacity, hit } = await page.evaluate(() => new Promise<{ opacity: number; hit: string | null }>((r) => {
    new MutationObserver((_, o) => {
      const m = document.querySelector('.skymenu');
      if (!m) return;
      o.disconnect();
      m.getAnimations({ subtree: true }).forEach((x) => { if (x instanceof CSSTransition) { x.pause(); x.currentTime = 160; } });
      const tile = m.querySelector('.sm-tools > a')!, q = tile.getBoundingClientRect(), a = document.elementFromPoint(q.x + 30, q.y + 30)?.closest('a');
      const seen = { opacity: Number(getComputedStyle(tile).opacity), hit: a?.textContent ?? null };
      a?.click();
      r(seen);
    }).observe(document.body, { childList: true, subtree: true });
    document.querySelector<HTMLElement>('.appbar-menu')!.click();
  }));
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1); // still coming up
  expect(hit).toBe('Insights');
  await expect(page).toHaveURL(/\/insights$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
