import { expect, test, type Page } from '@playwright/test';
import { fresh, lowestContrast, onboard, PASS, toDashboard } from './helpers';

/** Phase 49 (owner: "I dont like that you can scroll down when on the menu"): nothing moves under an open menu or panel. */
const phone = { hasTouch: true, isMobile: true, reducedMotion: 'reduce' } as const;
const over = (p: Page) => p.locator('.sm-scroll').evaluate((e) => e.scrollHeight - e.clientHeight);
const sideways = (p: Page) => p.locator('.sm-scroll').evaluate((e) => e.scrollWidth - e.clientWidth);

async function swipe(page: Page, x: number, y: number, by: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', { x, y, yDistance: by, speed: 1500 });
  await page.waitForTimeout(120);
}

test('a swipe anywhere on the menu moves neither the menu nor the page behind it; two fingers still zoom', async ({ browser }) => {
  const c = await browser.newContext({ ...phone, viewport: { width: 390, height: 664 } });
  const page = await c.newPage();
  await fresh(page);
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await swipe(page, 195, 500, -200); // the page itself scrolls, so there is something that could move
  const at = await page.evaluate(() => scrollY);
  expect(at).toBeGreaterThan(100);
  await swipe(page, 195, 200, 400);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.locator('.skymenu')).toBeVisible();
  const before = await page.evaluate(() => scrollY);
  for (const y of [40, 230, 560]) for (const by of [-250, 250]) {
    await swipe(page, 195, y, by);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    expect(await page.locator('.sm-scroll').evaluate((e) => e.scrollTop)).toBe(0);
  }
  // Safari pulls the page along unless the finger's movement itself is refused
  const refused = (fingers: number) => page.locator('.sm-orb').evaluate((el, n) => {
    const t = Array.from({ length: n }, (_, i) => new Touch({ identifier: i, target: el, clientX: 100 + i * 40, clientY: 200 }));
    return !el.dispatchEvent(new TouchEvent('touchmove', { touches: t, changedTouches: t, bubbles: true, cancelable: true }));
  }, fingers);
  expect(await refused(1)).toBe(true);
  expect(await refused(2)).toBe(false);
  // closed again, the page scrolls as before
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.skymenu')).toHaveCount(0);
  await swipe(page, 195, 500, -200);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before + 100);
  // the same under a panel
  const y = await page.evaluate(() => scrollY);
  await page.getByRole('button', { name: /^Add/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  for (const from of [40, 530]) await swipe(page, 195, from, -250);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await c.close();
});

test('the whole menu fits, upright and on its side, in both languages, with Lock in it; only what cannot fit scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  for (const es of [false, true]) {
    if (es) {
      await page.getByRole('button', { name: 'Close' }).click();
      await page.evaluate(() => localStorage.setItem('clarity.language', 'es'));
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await page.getByLabel('Frase de contraseña', { exact: true }).fill(PASS);
      await page.keyboard.press('Enter');
    }
    await page.getByRole('button', { name: es ? 'Más' : 'More', exact: true }).click();
    await expect(page.locator('.sm-foot > *')).toHaveCount(3);
    for (const [width, height] of [[320, 568], [375, 553], [375, 667], [390, 664], [390, 844], [430, 932], [667, 375], [740, 360], [844, 390]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/49-${es ? 'es' : 'en'}-${width}x${height}.png` });
      expect.soft(await over(page), `${es ? 'es' : 'en'} ${width}×${height}`).toBeLessThanOrEqual(0);
      expect.soft(await sideways(page), `sideways, ${width}×${height}`).toBe(0);
      const m = await page.evaluate(() => {
        const t = [...document.querySelectorAll<HTMLElement>('.sm-ground a, .sm-ground button')], o = document.querySelector('.sm-orb')!.getBoundingClientRect(), v = document.querySelector('.orb-v')!.getBoundingClientRect(), g = document.querySelector('.sm-ground')!.getBoundingClientRect();
        return { low: Math.min(...t.map((x) => x.getBoundingClientRect().height)), cut: t.filter((x) => x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1).length, off: t.filter((x) => { const r = x.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length, total: o.left >= 0 && v.bottom <= innerHeight && (v.bottom <= g.top + 1 || v.right <= g.left + 1) };
      });
      expect.soft(m, `${es ? 'es' : 'en'} ${width}×${height}`).toMatchObject({ cut: 0, off: 0, total: true });
      expect(m.low).toBeGreaterThanOrEqual(44);
    }
  }
  // far too little room: it can still be reached by scrolling
  await page.setViewportSize({ width: 320, height: 300 });
  expect(await over(page)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Bloquear' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Bloquear' })).toBeInViewport();
});

const SHOTS = process.env.SHOTS_DIR;
const orb = (p: Page) => p.evaluate(() => ({ rays: getComputedStyle(document.querySelector('.orb')!, '::before').backgroundImage, disc: getComputedStyle(document.querySelector('.orb > i')!).backgroundImage }));
/** The words on the sun or moon read well against every point under them, and it is a real sun or moon. */
async function reads(page: Page, dark: boolean, sel: string, name: string) {
  const o = await orb(page);
  if (dark) expect(o).toMatchObject({ rays: 'none', disc: expect.stringContaining('menu-moon') });
  else expect(o.rays).toContain('unlock-sun');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sun-${dark ? 'dark' : 'light'}-${name}.png` });
  if (!sel) return;
  const seen = await lowestContrast(page, sel);
  expect(seen.length).toBeGreaterThan(0);
  for (const w of seen) expect.soft(w.low, `${name}, ${dark ? 'dark' : 'light'}: ${w.text}`).toBeGreaterThanOrEqual(4.5);
}

for (const dark of [false, true]) {
  test(`a real sun or moon on the menu and the six setup pages, and what stands on it reads well: ${dark ? 'dark' : 'light'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light' });
    await page.setViewportSize({ width: 390, height: 844 });
    await fresh(page);
    const next = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await next('Get started');
    await reads(page, dark, '', '1-empty');
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByLabel('Confirm passphrase').fill(PASS);
    await reads(page, dark, '.orb em', '1');
    await next('Continue');
    const key = (await page.getByTestId('recovery-key').textContent())!;
    await reads(page, dark, '', '2');
    await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
    await next("I've saved it");
    await page.getByLabel('Current checking balance').fill('1200');
    await reads(page, dark, '.orb label, .orb .hint, .orb small, .orb .currency, .orb input', '3');
    await next('Continue');
    await reads(page, dark, '.orb label, .orb .orb-d, .orb em, .orb input', '4');
    await page.getByLabel('Next payday').fill('2026-09-12');
    await next('Continue');
    await page.getByLabel('Amount', { exact: true }).fill('1450');
    await page.getByLabel('Name').fill('Rent');
    await page.getByLabel('Due date').fill('2026-10-01');
    await reads(page, dark, '.orb label, .orb .orb-d, .orb em, .orb input', '5');
    await next('See my overview');
    await expect(page.getByTestId('go-dashboard')).toBeVisible();
    await reads(page, dark, '.orb .orb-k, .orb .orb-v, .orb .orb-s', '6');
    await toDashboard(page);
    await next('More');
    await expect(page.locator('.skymenu')).toBeVisible();
    await page.waitForTimeout(400);
    await reads(page, dark, '.orb .orb-k, .orb .orb-v', 'menu');
  });
}
