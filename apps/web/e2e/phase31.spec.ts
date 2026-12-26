import { expect, test, type Locator, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard, startOver } from './helpers';

/** Phase 31: one way for things to open, close and leave a list; at once with reduced motion; nothing left clipped. */
const go = (page: Page, to: string) => page.evaluate((t) => { history.pushState({}, '', t); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to);
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/** Presses the button and reads, frame by frame until it has rested, how tall the card around it is (Phase 57: the part itself is whole from the first frame, the card and what is below make room). */
const heights = (button: Locator) => button.evaluate(async (b) => {
  const card = b.closest<HTMLElement>('.card')!, now = () => Math.round(card.getBoundingClientRect().height), seen = [now()];
  (b as HTMLElement).click();
  for (const t0 = performance.now(); performance.now() - t0 < 900;) { await new Promise((r) => requestAnimationFrame(r)); seen.push(now()); }
  return seen;
});
const between = (seen: number[]) => new Set(seen.filter((h) => h > Math.min(seen[0]!, seen.at(-1)!) && h < Math.max(seen[0]!, seen.at(-1)!))).size;
const whole = (page: Page) => page.locator('#paid-list').evaluate((e) => { const p = e.parentElement!, c = getComputedStyle(p); return { clip: c.overflow, at: c.position, moved: c.transform, seen: c.opacity, left: document.querySelectorAll('[data-layout]').length }; });
const RESTED = { clip: 'visible', at: 'static', moved: 'none', seen: '1', left: 0 };

test('Paid this month opens and closes through the heights between, and rests unclipped', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await sample(page);
  await go(page, '/planning');
  const b = page.getByTestId('paid-toggle');
  await expect(b).toBeVisible();
  const up = await heights(b);
  expect(up.at(-1)! - up[0]!).toBeGreaterThan(40);
  expect(between(up)).toBeGreaterThan(2);
  expect([...up].sort((a, z) => a - z)).toEqual(up); // it only ever grows
  expect(await whole(page)).toEqual(RESTED);
  await b.focus();
  const down = await heights(b);
  await expect(b).toBeFocused(); // the keyboard stays on it
  expect(between(down)).toBeGreaterThan(2);
  expect(down.at(-1)).toBe(up[0]);
  await expect(page.locator('#paid-list')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('reopened while it closes, it turns round from where it is and is whole again once it rests', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  const seen = await page.getByTestId('paid-toggle').evaluate(async (b) => {
    const card = b.closest<HTMLElement>('.card')!, now = () => Math.round(card.getBoundingClientRect().height);
    const press = async (ms: number) => { (b as HTMLElement).click(); await new Promise((r) => setTimeout(r, ms)); await new Promise((r) => requestAnimationFrame(r)); return now(); };
    const shut = now();
    return { shut, opened: await press(900), closing: await press(80), reopening: await press(40), rested: (await new Promise((r) => setTimeout(r, 900)), now()) };
  });
  expect(seen.closing).toBeLessThan(seen.opened);
  expect(seen.closing).toBeGreaterThan(seen.shut);
  expect(seen.reopening).toBeGreaterThan(seen.shut); // not from the closed end
  expect(seen.rested).toBe(seen.opened);
  await expect(page.locator('#paid-list')).toHaveCount(1);
  expect(await whole(page)).toEqual(RESTED);
});

test('reduced motion: open or closed at once, never in between', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sample(page);
  await go(page, '/planning');
  const b = page.getByTestId('paid-toggle');
  const up = await heights(b);
  expect(up.at(-1)! - up[0]!).toBeGreaterThan(40);
  expect(between(up)).toBe(0);
  const down = await heights(b);
  expect(between(down)).toBe(0);
  expect(down.at(-1)).toBe(up[0]);
});

for (const width of [320, 390]) test(`phone ${width}: Planning's lists open in place without widening the page`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await sample(page);
  await go(page, '/planning');
  for (const id of ['plan-fold-bills', 'tl-more', 'paydays-more']) {
    const b = page.getByTestId(id);
    if (!(await b.count())) { expect(id).toBe('paydays-more'); continue; }
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // the first row that was hidden keeps the line above it
    const lines = await page.locator('.tl-day').evaluateAll((d) => new Set(d.map((e) => getComputedStyle(e).borderTopWidth)).size);
    expect(lines).toBe(1);
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'false');
  }
});

test('To review: a confirmed row closes up, out of reach, while the keyboard goes to the next one', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await go(page, '/import');
  await page.getByTestId('import-file').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from("Date,Description,Amount\n09/03/2026,TRADER JOE'S #552,-64.12\n09/02/2026,BEST BUY 118,-20.00\n") });
  await page.getByTestId('date-format').selectOption('MM/DD/YYYY');
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await page.getByTestId('import-review-categories').click();
  await expect(page.getByTestId('review-row')).toHaveCount(2);
  const seen = await page.evaluate(async () => {
    const [row, next] = [...document.querySelectorAll<HTMLElement>('[data-testid=review-row]')] as [HTMLElement, HTMLElement], tall = row.getBoundingClientRect().height, out: { faint: number; inert: boolean; tall: boolean }[] = [], y = [next.getBoundingClientRect().top];
    row.querySelector<HTMLElement>('[data-confirm]')!.click();
    for (const t0 = performance.now(); performance.now() - t0 < 1500;) {
      await new Promise((r) => requestAnimationFrame(r));
      y.push(next.getBoundingClientRect().top);
      if (!row.isConnected) continue;
      const faint = Number(getComputedStyle(row).opacity);
      if (faint < 1) out.push({ faint, inert: row.inert, tall: Math.abs(row.getBoundingClientRect().height - tall) < 1 });
    }
    return { out, y, gone: !row.isConnected };
  });
  expect(seen.gone).toBe(true);
  expect(seen.out.length).toBeGreaterThan(2);
  expect(seen.out.every((x) => x.inert && x.tall)).toBe(true); // out of reach, and its words keep their shape
  const [from, to] = [seen.y[0]!, seen.y.at(-1)!];
  expect(from - to).toBeGreaterThan(40);
  expect(new Set(seen.y.filter((v) => v < from - 1 && v > to + 1).map(Math.round)).size).toBeGreaterThan(2); // the next one slides up
  await expect(page.getByTestId('review-row')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-confirm') && !document.activeElement.closest('[inert]'))).toBe(true);
});

test('To review: the last row of a group closes up with it, and the very last one before "All caught up"', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await go(page, '/import');
  // one row without a category, two with a suggestion
  await page.getByTestId('import-file').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from("Date,Description,Amount\n09/03/2026,TRADER JOE'S #552,-64.12\n09/02/2026,BEST BUY 118,-20.00\n09/01/2026,ZZYX HOLDINGS,-15.00\n") });
  await page.getByTestId('date-format').selectOption('MM/DD/YYYY');
  await page.getByTestId('to-review').click();
  await page.getByTestId('commit-import').click();
  await page.getByTestId('import-review-categories').click();
  await expect(page.getByTestId('review-row')).toHaveCount(3);
  /** Handles the first row; how faint what goes is at each moment (its group, or the whole list with the very last row), the biggest single step of what is below it, and whether it could still be reached. */
  const handle = () => page.evaluate(async () => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid=review-row]')], row = rows[0]!, below = rows[1];
    const box = row.closest<HTMLElement>('.rv-sec')!, h: number[] = [], y = [below?.getBoundingClientRect().top ?? 0];
    let reachable = false, emptyEarly = false;
    row.querySelector<HTMLElement>('[data-confirm]')!.click();
    for (const t0 = performance.now(); performance.now() - t0 < 1200;) {
      await new Promise((r) => requestAnimationFrame(r));
      if (below?.isConnected) y.push(below.getBoundingClientRect().top);
      if (!row.isConnected) continue;
      const closing = row.closest('[inert]'), faint = Number(getComputedStyle(closing ?? box).opacity);
      if (closing) h.push(faint);
      else reachable ||= faint < 1;
      emptyEarly ||= !!document.querySelector('[data-testid=review-empty]');
    }
    return { between: new Set(h).size, gone: !row.isConnected, reachable, emptyEarly, total: y[0]! - y.at(-1)!, step: Math.max(...y.slice(1).map((v, i) => Math.abs(v - y[i]!))) };
  });
  const only = await handle(); // "Needs a category" had only this one
  expect(only).toMatchObject({ gone: true, reachable: false });
  expect(only.between).toBeGreaterThan(2);
  expect(only.step).toBeLessThan(only.total * 0.6); // what is below slides up instead of jumping
  await expect(page.getByTestId('review-needs')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-confirm') && !document.activeElement.closest('[inert]'))).toBe(true);
  await handle();
  const last = await handle();
  expect(last).toMatchObject({ gone: true, reachable: false, emptyEarly: false });
  expect(last.between).toBeGreaterThan(2);
  await expect(page.getByTestId('review-empty')).toBeVisible();
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.getByTestId('review-row')).toHaveCount(0);
});
