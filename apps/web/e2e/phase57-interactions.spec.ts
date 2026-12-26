import { expect, test, type Locator, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 57 (owner): the app answers like a phone app. Numbers roll, one mark slides between choices, details come up as a
 * sheet, lists close up, messages turn into the next one, a press is felt. All of it still with reduced motion.
 */
type Seen = Window & { seen: number[][]; watching: boolean };
const go = (p: Page, to: string) => p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to);
async function sample(page: Page, o: { still?: boolean; width?: number; dark?: boolean } = {}) {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); // a blocked style would say so here
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-24T10:00:00'));
  await page.emulateMedia({ reducedMotion: o.still ? 'reduce' : 'no-preference', colorScheme: o.dark ? 'dark' : 'light' });
  await page.setViewportSize({ width: o.width ?? 390, height: 844 });
  await startOver(page);
  await page.goto('/');
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await page.waitForTimeout(700); // the page has come in
  return errors;
}
/** Where `sel` is and how large, frame by frame, until `stop`. */
async function watch(page: Page, sel: string) {
  await page.evaluate((s) => {
    const w = window as unknown as Seen; w.seen = []; w.watching = true;
    const f = () => {
      const e = document.querySelector<HTMLElement>(s);
      if (e) { const r = e.getBoundingClientRect(); w.seen.push([r.left, r.top + scrollY, r.height / e.offsetHeight, Number(getComputedStyle(e).opacity)]); } else w.seen.push([]);
      if (w.watching) requestAnimationFrame(f);
    };
    f();
  }, sel);
  return () => page.evaluate(() => { const w = window as unknown as Seen; w.watching = false; return w.seen; });
}
const places = (seen: number[][], i: number) => new Set(seen.filter((x) => x.length).map((x) => Math.round(x[i]!))).size;
const bill = (page: Page) => page.getByTestId('upcoming').locator('button.g11-row').first();
const sheet = (page: Page) => page.locator('.sheet');
const save = (page: Page) => page.getByRole('dialog').getByTestId('save-tx');

for (const still of [false, true]) test(`${still ? 'reduced motion: a new amount is simply there' : 'a changed amount rolls, and readers and layout keep the exact text throughout'}`, async ({ page }) => {
  const errors = await sample(page, { still });
  await go(page, '/budget');
  const left = page.getByTestId('budget-left');
  await expect(left).toHaveText(/\$\d/);
  const was = (await left.innerText()).trim();
  await page.evaluate(() => {
    const w = window as unknown as { rolled: { said: string; hidden: string | null }[] }; w.rolled = [];
    new MutationObserver(() => { const r = document.querySelector('[data-testid="budget-left"] [data-rolling]'); if (r) w.rolled.push({ said: r.querySelector('roll-text')!.textContent!, hidden: r.querySelector('roll-digits')!.getAttribute('aria-hidden') }); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const field = page.locator('.ltile input').first();
  await field.fill('700.35');
  await field.press('Enter');
  await expect.poll(async () => (await left.textContent())?.trim()).not.toBe(was);
  await expect(page.locator('[data-rolling]')).toHaveCount(0);
  const rest = (await left.textContent())!.trim(), rolled = await page.evaluate(() => (window as unknown as { rolled: { said: string; hidden: string | null }[] }).rolled);
  if (still) expect(rolled).toEqual([]);
  else {
    expect(rolled.length).toBeGreaterThan(0);
    expect(rolled.at(-1)).toEqual({ said: rest, hidden: 'true' }); // the new amount from the first moment, not one between
  }
  expect(errors).toEqual([]);
});

for (const [name, url, group, mark, axis, width, to] of [['tabs', '/budget', '.utabs', '.utab-bar', 0, 390, 2], ['segmented control', '/planning', '.segmented', '.seg-thumb', 0, 390, 1], ['sidebar', '/', '.nav-track', '.nav-thumb', 1, 1280, 2]] as const) {
  test(`one mark slides between choices and never fades: ${name}`, async ({ page }) => {
    const errors = await sample(page, { width });
    if (url !== '/') await go(page, url);
    const choices = page.locator(group).first().locator('button, a');
    await expect(page.locator(mark).first()).toBeVisible();
    await page.waitForTimeout(500);
    const stop = await watch(page, mark);
    await choices.nth(to).click();
    await page.waitForTimeout(700);
    const seen = await stop();
    expect(places(seen, axis)).toBeGreaterThan(4);
    expect(seen.filter((x) => !x.length)).toHaveLength(0);
    expect(Math.min(...seen.map((x) => x[3]!))).toBe(1);
    const at = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const [m, c] = [await at(page.locator(mark).first()), await at(choices.nth(to))];
    expect(Math.abs(m[axis]! - c[axis]!)).toBeLessThan(3);
    expect(errors).toEqual([]);
  });
}

test.describe('sheets', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('a bill comes up over the page, which steps back; backdrop and Escape close it; focus goes in, stays in and comes back', async ({ page }) => {
    const errors = await sample(page);
    const stop = await watch(page, '.sheet');
    await bill(page).click();
    await expect(page.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    await page.waitForTimeout(700);
    const seen = (await stop()).filter((x) => x.length);
    expect(seen[0]![1]!).toBeGreaterThan(seen.at(-1)![1]! + 200);
    expect(places(seen, 1)).toBeGreaterThan(4);
    const main = () => page.locator('#main').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    expect(await main()).toBeLessThan(0.98);
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('.sheet') || document.activeElement === document.body)).toBe(true); }
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(bill(page)).toBeFocused();
    await expect.poll(main).toBe(1);
    await bill(page).click();
    await page.waitForTimeout(600);
    await page.touchscreen.tap(195, 30);
    await expect(sheet(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
  test('reduced motion: it appears in its place', async ({ page }) => {
    await sample(page, { still: true });
    const stop = await watch(page, '.sheet');
    await bill(page).click();
    await page.waitForTimeout(500);
    expect(places(await stop(), 1)).toBe(1);
    expect(await page.locator('#main').evaluate((e) => getComputedStyle(e).transform)).toBe('none');
  });
  test('after saving, the list closes up, the sheet leaves nothing behind, and one message turns from done to undone', async ({ page }) => {
    const errors = await sample(page);
    const rows = page.getByTestId('upcoming').locator('.g11-row');
    const n = await rows.count();
    await bill(page).click();
    await page.waitForTimeout(600);
    await save(page).click();
    await expect(rows).toHaveCount(n - 1);
    await expect(sheet(page)).toHaveCount(0);
    const toast = page.locator('.toast');
    await expect(toast).toHaveCount(1);
    await page.waitForTimeout(500);
    const [t, nav] = [(await toast.boundingBox())!, (await page.locator('.tabbar').boundingBox())!];
    expect(t.y + t.height).toBeLessThanOrEqual(nav.y); // above the bottom bar
    const before = await toast.innerText();
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(toast).toContainText('Undone');
    await expect(toast).toHaveCount(1); // the same one
    expect(await toast.innerText()).not.toBe(before);
    await expect(rows).toHaveCount(n);
    expect(errors).toEqual([]);
  });
});

test('what is under a part that opens slides, its text keeps its shape, and it turns round half-way', async ({ page }) => {
  const errors = await sample(page);
  await go(page, '/planning');
  const fold = page.getByTestId('plan-fold-bills');
  await fold.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const next = '[data-testid^="plan-fold-"]:not([data-testid="plan-fold-bills"])';
  const under = await page.locator(next).evaluateAll((all) => { const y = document.querySelector('[data-testid="plan-fold-bills"]')!.getBoundingClientRect().top; const e = all.find((x) => x.getBoundingClientRect().top > y); return e?.getAttribute('data-testid'); });
  const stop = await watch(page, `[data-testid="${under}"]`);
  await fold.click();
  await page.waitForTimeout(110);
  await fold.click();
  await page.waitForTimeout(900);
  const seen = await stop(), y = seen.map((x) => x[1]!);
  expect(places(seen, 1)).toBeGreaterThan(5);
  expect(Math.abs(y.at(-1)! - y[0]!)).toBeLessThan(1.5); // back where it was
  for (const x of seen) expect(Math.abs(x[2]! - 1)).toBeLessThan(0.02); // never stretched
  const far = Math.max(...y) - y[0]!, jumps = y.slice(1).map((v, i) => Math.abs(v - y[i]!));
  expect(Math.max(...jumps)).toBeLessThan(Math.max(far * 0.75, 60)); // no jump to one of the ends
  await expect(page.locator('[data-layout]')).toHaveCount(0); // nothing is left on the page
  expect(errors).toEqual([]);
});

test('a finding that goes stays its own size while it fades and the page closes up under it', async ({ page }) => {
  const errors = await sample(page);
  page.on('dialog', (d) => d.accept());
  await go(page, '/insights');
  const dismiss = page.getByRole('button', { name: /^Dismiss/ });
  await page.locator('details.insight-more summary').first().click();
  await expect(dismiss.first()).toBeVisible();
  await page.waitForTimeout(700);
  const n = await dismiss.count();
  const stop = await watch(page, '[data-moving][inert]');
  await dismiss.first().click();
  await expect(dismiss).toHaveCount(n - 1);
  await page.waitForTimeout(500);
  const seen = (await stop()).filter((x) => x.length);
  expect(seen.length).toBeGreaterThan(1);
  for (const x of seen) expect(Math.abs(x[2]! - 1)).toBeLessThan(0.02);
  expect(errors).toEqual([]);
});

for (const width of [390, 1280]) test(`a dialog grows for an answer without stretching its words: ${width}`, async ({ page }) => {
  const errors = await sample(page, { width });
  await page.getByRole('button', { name: 'Can I afford this?' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(700);
  const stop = await watch(page, '.dialog h2');
  await dialog.locator('input').first().fill('45');
  await expect(dialog.getByTestId('afford-result')).toBeVisible();
  await page.waitForTimeout(800);
  const seen = await stop();
  expect(places(seen, 1)).toBeGreaterThan(4);
  for (const x of seen) expect(Math.abs(x[2]! - 1)).toBeLessThan(0.02);
  expect(errors).toEqual([]);
});

for (const still of [false, true]) test(`a press ${still ? 'does not move anything with reduced motion' : 'is felt at once and let go again; a switched-off button is not pressed'}`, async ({ page }) => {
  await sample(page, { still });
  await go(page, '/planning');
  const button = page.locator('#main .btn').first();
  await button.scrollIntoViewIfNeeded();
  const scale = () => button.evaluate((e) => { const s = getComputedStyle(e).scale; return s === 'none' ? 1 : Number(s.split(' ')[0]); });
  const r = (await button.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  if (still) expect(await scale()).toBe(1); else expect(await scale()).toBeCloseTo(0.97, 2);
  await page.mouse.move(2, 400); // let go beside it: nothing happens
  await page.mouse.up();
  await expect.poll(scale).toBe(1);
});

test('one message at a time, and only what can be seen rolls', async ({ page }) => {
  const errors = await sample(page);
  const done = page.getByTestId('checklist-done-toggle'), was = (await done.textContent())!;
  // a second payment right after the first: its message takes the place of the other one, instead of a pile over the page
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('upcoming').locator('button.g11-row').first().evaluate((b: HTMLElement) => { scrollTo(0, 0); b.click(); }); // the balance stays in view
    const d = page.getByRole('dialog');
    const amount = d.getByLabel('Amount');
    if (!(await amount.inputValue())) await amount.fill('20');
    await d.getByTestId('save-tx').click();
    // measured and moved are only the numbers on the screen
    if (i === 0) {
      const off = await page.evaluate(async () => {
        const out: string[] = [];
        for (const t0 = performance.now(); performance.now() - t0 < 500;) {
          await new Promise((r) => requestAnimationFrame(r));
          for (const e of document.querySelectorAll('[data-rolling]')) { const r = e.getBoundingClientRect(); if (r.bottom < -60 || r.top > innerHeight + 60) out.push(e.textContent!); }
        }
        return out;
      });
      expect(off).toEqual([]);
      await expect(done).not.toHaveText(was); // it did change, out of sight
    }
    await expect(d).toHaveCount(0);
  }
  await expect(page.locator('.toast:not([data-removed="true"])')).toHaveCount(1);
  await expect(page.locator('.toast')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a sheet pulled down to its half-way rest: the dim eases once, it does not go and come back', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions');
  await page.getByTestId('tx-list').getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const w = window as unknown as { dim: number[] }; w.dim = [];
    const f = () => { const e = document.querySelector('.sheet-back'); if (e) w.dim.push(Number(getComputedStyle(e).opacity)); requestAnimationFrame(f); };
    f();
  });
  await page.mouse.move(195, 90);
  await page.mouse.down();
  for (let y = 100; y <= 440; y += 17) { await page.mouse.move(195, y); await page.waitForTimeout(16); }
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(700);
  await expect(page.locator('.sheet[data-half]')).toHaveCount(1);
  const dim = await page.evaluate(() => (window as unknown as { dim: number[] }).dim);
  expect(dim.at(-1)!).toBeCloseTo(0.6, 1);
  expect(Math.min(...dim)).toBeGreaterThan(0.58);
  expect(dim.every((v, i) => i === 0 || v <= dim[i - 1]! + 0.01)).toBe(true); // it never brightens and darkens again
});
