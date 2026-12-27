import { devices, expect, test, type Page } from './test';
import { SETTINGS, startOver } from './helpers';

/** Phase 27: Daybreak. The sun on Home, the liquid budget tiles, and the six colours. Sample data, Friday Nov 13, 2026. */
const start = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.locator('.shell').getByTestId('timeline')).toBeVisible(); // Phase 64: Home's own sky, not the one in the first page's film, which leaves a moment later
};
const go = (page: Page, url: string) => page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, url);
const balance = (page: Page) => page.getByTestId('sky-balance').getAttribute('data-amount');
const look = (page: Page) => page.evaluate(() => document.documentElement.dataset.look);

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 15'];
test.describe('on a phone', () => {
  test.use({ ...iPhone });

  test('a swipe anywhere on the sky moves the sun a day at a time; a tap goes to that day; up and down still scrolls', async ({ page }) => {
    await start(page);
    expect(await balance(page)).toBe('$2,871.23');
    const pic = (await page.locator('.arc .tl-pic').boundingBox())!;
    const step = pic.width / 48;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
    // swipe from the middle of the sky, nowhere near the sun: 5 days to the right is Nov 18 (electricity, ≈ −$91.40)
    const [x, y] = [pic.x + pic.width / 2, pic.y + 60];
    await touch('touchStart', x, y);
    for (let i = 1; i <= 10; i++) await touch('touchMove', x + (step * 5 * i) / 10, y);
    await touch('touchEnd');
    await expect(page.getByTestId('sun')).toHaveAttribute('data-day', '5');
    expect(await balance(page)).toBe('$2,779.83');
    await expect(page.getByTestId('sky-day')).toContainText('Electricity ≈ −$91.40');
    await expect(page.getByTestId('sky-day')).toContainText('estimates included');
    // a tap six days in: Nov 19, payday
    await page.touchscreen.tap(pic.x + step * 6, pic.y + 20);
    await expect(page.getByTestId('sun')).toHaveAttribute('data-day', '6');
    expect(await balance(page)).toBe('$4,639.83');
    // an up-and-down swipe that starts on the sky scrolls the page and leaves the sun where it is
    await touch('touchStart', x, y + 80);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', x, y + 80 - i * 14); await page.waitForTimeout(16); }
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);
    await expect(page.getByTestId('sun')).toHaveAttribute('data-day', '6');
  });

  test('a fast swipe: the sun glides along its path to the day, never across the sky or backwards; a flick is not a tap', async ({ page }) => {
    await start(page);
    const pic = (await page.locator('.arc .tl-pic').boundingBox())!, step = pic.width / 48, y = pic.y + 60;
    /** Sends the touches as fast as they can go and reads where the sun is, frame by frame. */
    const swipe = (xs: number[], y: number) => page.evaluate(async ({ xs, y }) => {
      const sky = document.querySelector<HTMLElement>('[data-testid=timeline]')!, sun = document.querySelector<HTMLElement>('.sun')!, w = sky.querySelector('.tl-pic')!.getBoundingClientRect().width;
      sky.setPointerCapture = () => undefined; // these touches are made here, so there is no real pointer to hold
      const send = (type: string, x: number) => sky.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, pointerId: 1, pointerType: 'touch' }));
      send('pointerdown', xs[0]!);
      xs.slice(1, -1).forEach((x) => send('pointermove', x));
      send('pointerup', xs.at(-1)!);
      const at: number[] = [], off: number[] = [];
      for (const t0 = performance.now(); performance.now() - t0 < 800;) {
        await new Promise((r) => requestAnimationFrame(r));
        const s = getComputedStyle(sun), pct = (parseFloat(s.left) / w) * 100;
        at.push(pct);
        off.push(Math.abs(parseFloat(s.top) - (150 - Math.sin((Math.PI * pct) / 100) * 118)));
      }
      return { day: Number(sun.dataset.day), at, off: Math.max(...off) };
    }, { xs, y });
    // 40 days to the right in three touches
    const far = await swipe([pic.x + 10, pic.x + 10 + step * 15, pic.x + 10 + step * 30, pic.x + 10 + step * 40, pic.x + 10 + step * 40], y);
    expect(far.day).toBe(40);
    expect(far.off).toBeLessThan(1.5);
    expect(far.at.every((x, i) => i === 0 || x >= far.at[i - 1]! - 0.01)).toBe(true);
    expect(new Set(far.at.map((x) => Math.round(x))).size).toBeGreaterThan(6); // seen on the way, not only at the end
    expect(far.at.at(-1)).toBeCloseTo((40 / 48) * 100, 1);
    // a flick to the right whose movement only comes with the release, far to the left of the sun: on, not back to the finger
    const flick = await swipe([pic.x + 30, pic.x + 30 + step * 5], y);
    expect(flick.day).toBe(45);
    expect(flick.at.every((x, i) => i === 0 || x >= flick.at[i - 1]! - 0.01)).toBe(true);
    const back = await swipe([pic.x + step * 40, pic.x + step * 20], y);
    expect(back.day).toBe(25);
    expect(back.off).toBeLessThan(1.5);
  });

  test('budget tiles: what is left, what was spent, and a budget that can still be edited; the liquid is as high as the share spent', async ({ page }) => {
    await start(page);
    await go(page, '/budget');
    const g = page.getByTestId('budget-cat_groceries');
    await expect(page.locator('.ltile')).toHaveCount(5);
    await expect(g).toContainText('$333.55 left');
    await expect(g).toContainText('$116.45 spent of');
    const input = g.getByLabel('Monthly budget for Groceries');
    await expect(input).toHaveValue('450.00');
    const fill = () => g.evaluate((el) => (el.getBoundingClientRect().bottom - el.querySelector('.liquid')!.getBoundingClientRect().top) / el.clientHeight);
    await expect.poll(fill).toBeCloseTo(0.26, 1); // 116.45 / 450.00
    // 116.45 of 100.00 is over by 16.45, and the tile is full
    await input.fill('100');
    await input.press('Enter');
    await expect(g).toContainText('Over by $16.45');
    await expect(g).toHaveClass(/over/);
    await expect.poll(fill).toBeGreaterThan(0.97);
  });

  test('every tile and the sun fit at 320 px, in Spanish too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await start(page);
    for (const lang of ['English', 'Español']) {
      await go(page, '/settings#preferences');
      await page.getByRole('group', { name: /^(Language|Idioma)/ }).getByRole('button', { name: lang }).click();
      for (const url of ['/', '/budget', ...SETTINGS]) {
        await go(page, url);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${lang} ${url}`).toBeLessThanOrEqual(320);
        // nothing past its tile's or row's edge, and no name broken inside a word
        expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.budget-row :is(.name button, .col-left, .col-spent)')].filter((e) => {
          if (!e.checkVisibility()) return false;
          const row = e.closest('.budget-row')!.getBoundingClientRect(), r = document.createRange();
          r.selectNodeContents(e);
          const rects = [...r.getClientRects()];
          const lines = new Set(rects.map((x) => Math.round(x.top))).size;
          return Math.max(...rects.map((x) => x.right)) > row.right + 0.5 || (e.matches('.name button') && lines > e.textContent!.trim().split(/\s+/).length);
        }).map((e) => e.textContent)), `${lang} ${url}`).toEqual([]);
        expect(await page.locator('.ltile :is(button, .col-left, .col-spent), .looks span').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent))).toEqual([]);
      }
    }
  });
});

test('the sun is also a slider for the keyboard and screen readers', async ({ page }) => {
  await start(page);
  const s = page.getByRole('slider', { name: 'Projected balance by day' });
  await s.focus();
  await expect(s).toHaveAttribute('aria-valuetext', 'Balance now: $2,871.23.');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(s).toHaveAttribute('aria-valuetext', 'Wed, Nov 18: $2,779.83. Electricity ≈ −$91.40');
  await page.keyboard.press('End');
  await expect(page.getByTestId('sun')).toHaveAttribute('data-day', '48');
  await page.keyboard.press('Home');
  await expect(page.getByTestId('sun')).toHaveAttribute('data-day', '0');
});

test('Preferences: Daybreak is the default; all six can be chosen and apply at once', async ({ page }) => {
  await start(page);
  expect(await look(page)).toBe('daybreak');
  await go(page, '/settings#preferences');
  const group = page.getByRole('group', { name: 'Color', exact: true });
  await expect(group.getByRole('button')).toHaveText(['Daybreak', 'Lagoon', 'Blurple', 'Clear sky', 'Citrus', 'Pearl']);
  await expect(group.getByRole('button', { pressed: true })).toHaveText(['Daybreak']);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // each look's base colour, light
  for (const [name, id, rgb] of [['Lagoon', 'lagoon', 'rgb(211, 244, 242)'], ['Blurple', 'blurple', 'rgb(223, 224, 255)'], ['Clear sky', 'clearsky', 'rgb(242, 248, 255)'], ['Citrus', 'citrus', 'rgb(255, 243, 196)'], ['Pearl', 'pearl', 'rgb(241, 241, 244)'], ['Daybreak', 'daybreak', 'rgb(207, 227, 255)']] as const) {
    await group.getByRole('button', { name }).click();
    await expect.poll(() => look(page)).toBe(id);
    await expect.poll(bg).toBe(rgb);
    await expect(group.getByRole('button', { pressed: true })).toHaveText([name]);
  }
});

for (const scheme of ['light', 'dark'] as const) test(`Home's "Why?" (${scheme}): the main text colour in Clear sky, the link colour in the other five`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await start(page);
  for (const id of ['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl']) {
    await page.evaluate((id) => { document.documentElement.dataset.look = id; }, id);
    const like = await page.evaluate((v) => { const e = document.body.appendChild(document.createElement('i')); e.style.color = `var(${v})`; const c = getComputedStyle(e).color; e.remove(); return c; }, id === 'clearsky' ? '--c-text' : '--c-accent');
    await expect(page.getByTestId('why-sts'), id).toHaveCSS('color', like);
  }
});

test('Reduce motion: nothing in the sky, the sun or the tiles moves by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getTiming().iterations ?? 1) !== 1).length);
  expect(await running()).toBe(0);
  await go(page, '/budget');
  await expect(page.locator('.ltile').first()).toBeVisible();
  expect(await running()).toBe(0);
});

test('Light, Dark and OLED chosen by hand use the chosen colour, whatever the computer’s own setting', async ({ page }) => {
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  for (const system of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: system, reducedMotion: 'reduce' });
    await start(page);
    await go(page, '/settings#preferences');
    const pick = (group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name }).click();
    await pick('Theme', 'Light');
    await expect.poll(bg).toBe('rgb(207, 227, 255)'); // #CFE3FF
    await pick('Theme', 'Dark');
    await expect.poll(bg).toBe('rgb(13, 16, 48)'); // #0D1030
    await pick('Dark style', 'OLED');
    await expect.poll(bg).toBe('rgb(0, 0, 0)');
    await pick('Theme', 'Light');
    await expect.poll(bg).toBe('rgb(207, 227, 255)');
    await page.getByTestId('look-lagoon').click();
    await expect.poll(bg).toBe('rgb(211, 244, 242)'); // #D3F4F2
  }
});
