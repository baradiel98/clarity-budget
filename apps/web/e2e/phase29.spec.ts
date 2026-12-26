import { expect, test, type Page } from './test';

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
  test(`the starter page (${scheme}): one blue button and the sun on the first screen, at every width`, async ({ page }) => {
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
      // Phase 34: the working sun is above the buttons, not below the first screen
      const [note, start] = [(await page.getByTestId('sky-day').boundingBox())!, (await page.getByRole('button', { name: 'Get started' }).boundingBox())!];
      expect(note.y + note.height, `the sun and its note at ${w}`).toBeLessThanOrEqual(start.y);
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
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Understand your money. Privately.');
  const pre = page.getByTestId('welcome-preview');
  await expect(pre).toContainText('Sample data');
  // the order they are read in (Phase 34): the corner, the sun, then the two ways in
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Restore a backup' })).toBeFocused();
  // the preview's sun is the same slider as on Home
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(pre.getByTestId('sun')).toHaveAttribute('data-day', '1');
  for (const name of ['Get started', 'Explore sample data']) { await page.keyboard.press('Tab'); await expect(page.getByRole('button', { name })).toBeFocused(); }
  await page.keyboard.press('Tab');
  // The QA review (D2): the line leads to the facts below the first screen, which are always there to read
  await expect(page.getByTestId('welcome-privacy')).toBeFocused();
  const where = page.locator('[data-fact=where]');
  await expect(where).not.toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Before you start' })).toBeFocused();
  await expect(where).toBeInViewport();
  await expect(where).toContainText('Only in this browser, on this device, encrypted.');
  await expect(where).toContainText('no server holding your finances');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible(); // still no workspace
});

test('the starter page opens still; the tour plays on a tap, ends on the live card, and then the sun rises forward to a payday', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    const f = () => { const d = document.querySelector<HTMLElement>('.sun')?.dataset.day; if (d !== undefined && Number(d) !== seen.at(-1)) seen.push(Number(d)); requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  const sun = page.getByTestId('sun'), film = page.getByTestId('starter-film'), seen = () => page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  await open(page);
  const play = page.getByRole('button', { name: 'Play a short tour' });
  await expect(play).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await seen()).toEqual([0]); // nothing moves by itself
  await expect(page.getByTestId('sky-day')).toHaveText('Swipe the sky to see your balance on a later day.');
  await expect(page.locator('.film-card')).toHaveCount(0);

  const rest = (await play.boundingBox())!;
  await play.click();
  const stop = page.getByRole('button', { name: 'Stop the tour' });
  await expect(stop).toBeVisible();
  // one control in one place: nothing on the page moves when the tour starts, and no card comes over it
  expect(await stop.boundingBox()).toEqual(rest);
  await expect(page.locator('.film-card')).toHaveCount(3);
  await expect(page.locator('.film-rest')).toHaveAttribute('aria-hidden', 'true');
  const stage = (await page.locator('.film-stage').boundingBox())!;
  expect(stage.y + stage.height).toBeLessThanOrEqual(rest.y);
  // the camera is on Next up from 2.2 s to 3.4 s: the card fills the picture
  await page.waitForTimeout(2300);
  const [next, live] = [(await page.locator('.film-next').boundingBox())!, (await play.or(stop).boundingBox())!];
  expect(Math.abs(next.x - 24)).toBeLessThan(2);
  expect(next.width).toBeGreaterThan(330);
  expect(live).toEqual(rest);
  expect(await sideways(page)).toBe(0);

  await expect(film).toHaveAttribute('data-mode', 'done', { timeout: 12_000 });
  await expect(page.locator('.film-card')).toHaveCount(0);
  // Nov 13 to Dec 31 is 48 days; paydays Nov 19, Dec 3, Dec 17 and 31: Dec 3 (day 20) is nearest the middle
  await expect(sun).toHaveAttribute('data-day', '20');
  await page.waitForTimeout(400);
  const days = await seen();
  expect(days[0]).toBe(0);
  expect(days.length).toBeGreaterThan(8); // it travels, it does not jump
  expect(days.every((d, i) => i === 0 || d > days[i - 1]!)).toBe(true);
  await expect(page.getByTestId('sky-balance')).toContainText('Thu, Dec 3');
  // the balance shown is called a projection, and how to move the sun is said
  await expect(page.getByTestId('sky-day')).toHaveText('Projected end of day, estimates included.Swipe the sky to see your balance on a later day.');
  // a hand on it: what the day holds, and it stays where it is put
  const box = (await page.getByTestId('timeline').boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 60, { steps: 6 });
  await page.mouse.up();
  expect(Number(await sun.getAttribute('data-day'))).toBeLessThan(12);
  await expect(page.getByTestId('sky-day')).not.toContainText('Swipe the sky');
  // played again, it starts from today
  await play.click();
  await expect(sun).toHaveAttribute('data-day', '0');
});

test('the starter page: Stop, or a tap on the picture, returns the camera from where it is; the keyboard stops at once; none under Reduce Motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page);
  const film = page.getByTestId('starter-film'), sun = page.getByTestId('sun');
  const play = page.getByRole('button', { name: 'Play a short tour' }), stop = page.getByRole('button', { name: 'Stop the tour' });
  const offset = () => page.locator('.film-board').evaluate((e) => { const m = getComputedStyle(e).transform; return m === 'none' ? 0 : new DOMMatrix(m).e; });
  await play.click();
  await page.waitForTimeout(2600); // on Next up, one card to the right
  expect(await offset()).toBeLessThan(-300);
  // every place the camera passes on its way back: no jump, only towards the live card
  await page.evaluate(() => {
    const way: number[] = ((window as unknown as { way: number[] }).way = []);
    const f = () => { const m = getComputedStyle(document.querySelector('.film-board')!).transform; way.push(m === 'none' ? 0 : new DOMMatrix(m).e); requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await stop.click();
  await expect(film).toHaveAttribute('data-mode', 'still');
  const way = await page.evaluate(() => (window as unknown as { way: number[] }).way);
  expect(way[0]).toBeLessThan(-300);
  expect(way.at(-1)).toBe(0);
  expect(way.every((x, i) => i === 0 || x >= way[i - 1]! - 0.5)).toBe(true);
  await page.waitForTimeout(1200);
  await expect(sun).toHaveAttribute('data-day', '0'); // stopped: no rise

  await play.click();
  await page.waitForTimeout(600);
  await page.locator('.film-stage').click({ position: { x: 150, y: 150 } });
  await expect(film).toHaveAttribute('data-mode', 'still');

  await play.focus();
  await page.keyboard.press('Enter');
  await expect(stop).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(play).toBeFocused();
  expect(await film.getAttribute('data-mode')).toBe('still');
  expect(await page.locator('.film-card').count()).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(sun).toBeVisible();
  await expect(play).toHaveCount(0);
});

test('the starter page: the tour in Spanish names every card, and a month\'s first day shows the month before by name', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Ver un recorrido corto' }).click();
  await expect(page.getByRole('button', { name: 'Detener el recorrido' })).toBeVisible();
  await expect(page.locator('.film-next .film-h')).toHaveText('Lo que sigue');
  await expect(page.locator('.film-ring')).toContainText('En qué se fue');
  await expect(page.locator('.film-ring')).toContainText('gastado en noviembre');
  await expect(page.locator('.film-budgets')).toContainText('Presupuestos');
  await expect(page.locator('.film-budgets')).toContainText('restantes');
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
  await page.getByRole('button', { name: 'Explore sample data' }).click(); await expect(page.locator('.shell')).toBeVisible();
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
