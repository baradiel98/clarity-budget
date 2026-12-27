import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from './test';
import { startOver } from './helpers';

/**
 * Phase 55: the moments between. What goes closes up, what comes opens in its place, a finished import draws its tick, the
 * import steps come from the side they lie on, a new colour blends in; all at once with reduced motion.
 */
type W = Window & { __blends?: number };
const CSV = fileURLToPath(new URL('./statement.csv', import.meta.url));
const go = async (page: Page, to: string) => { await page.evaluate((t) => { history.pushState({}, '', t); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to); };
async function sample(page: Page, still = false, stepped = false) {
  await page.emulateMedia({ reducedMotion: still ? 'reduce' : 'no-preference' });
  if (stepped) await page.clock.install({ time: new Date('2026-12-24T10:00:00') }); else await page.clock.setFixedTime(new Date('2026-12-24T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/**
 * How tall `sel` is, from just before `press` until it has rested, one reading for each 16 ms of the page's own clock (so a busy
 * machine skips nothing; the browser's own animations don't follow it, so how a row rests is a test of its own below); and whether the page ever got wider than the screen.
 */
async function heights(page: Page, sel: string, press: () => Promise<unknown>, what: 'height' | 'place' = 'height') {
  // Phase 57: a list without a card of its own has no edge to follow: what lies under it is followed instead (`place`)
  const read = () => page.evaluate(([s, w]) => { const r = document.querySelector(s!)?.getBoundingClientRect(); return [Math.round(r ? (w === 'place' ? r.top + scrollY : r.height) : 0), document.documentElement.scrollWidth - innerWidth] as const; }, [sel, what]);
  // What moved before has come to rest (lib/moves.ts takes its marks away). On a busy machine a card could still be opening here: the
  // app then rightly turns round from where it is, and only the 6 px it had grown were left to count (the failures of 2026-12-27).
  await expect(page.locator('[data-layout]')).toHaveCount(0);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const seen = [(await read())[0]]; let wide = 0;
  await press();
  // the save or the calculation takes real time; once it moves, 640 ms of the page's clock is more than every one of these takes
  for (let after = 0, n = 0; after < 40 && n < 400; n++) {
    await page.clock.runFor(16);
    const [h, w] = await read();
    seen.push(h); wide = Math.max(wide, w);
    if (h !== seen[0] || after) after++;
  }
  await page.clock.resume();
  return { seen, wide };
}
const between = (seen: number[]) => { const a = seen[0]!, z = seen.at(-1)!; return new Set(seen.filter((h) => h > Math.min(a, z) && h < Math.max(a, z))).size; };

for (const still of [false, true]) test(`${still ? 'reduced motion: at once' : 'through the heights between'}: a paid bill, a dismissed finding, an answer, a what-if change`, async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page, still, true);
  const check = (r: { seen: number[]; wide: number }, way: 'opens' | 'closes') => {
    const [a, z] = [r.seen[0]!, r.seen.at(-1)!];
    if (way === 'opens') expect(z).toBeGreaterThan(a); else expect(z).toBeLessThan(a);
    if (still) expect(between(r.seen)).toBeLessThanOrEqual(1); else expect(between(r.seen)).toBeGreaterThan(5);
    expect(r.wide).toBeLessThanOrEqual(0);
  };

  // Next up: the payment leaves, the one under it takes its place and has no line above it
  const row = page.getByTestId('upcoming').locator('button.g11-row').first();
  await row.click();
  const save = page.getByRole('dialog').getByTestId('save-tx');
  await expect(save).toBeVisible();
  check(await heights(page, '.upcoming-note', () => save.click(), 'place'), 'closes');
  await expect(page.getByTestId('upcoming').locator('.g11-row')).toHaveCount(2);
  expect(await page.getByTestId('upcoming').locator('.g11-row').evaluateAll((e) => e.map((x) => getComputedStyle(x).borderTopWidth))).toEqual(['0px', '1px']);

  // a finding: dismissed, then brought back
  await go(page, '/insights');
  await page.locator('.insight-more > summary').first().click();
  check(await heights(page, '[data-testid="repeated"]', () => page.getByTestId('repeated').getByRole('button', { name: /^Dismiss/ }).first().click()), 'closes');
  await expect(page.getByTestId('insights-all-dismissed')).toBeVisible();
  const back = await heights(page, '[data-testid="repeated"]', () => page.getByTestId('insights-restore').click());
  if (!still) expect(new Set(back.seen).size).toBeGreaterThan(3);
  await expect(page.getByTestId('repeated').locator('.insight')).toHaveCount(1);
  await expect(page.getByTestId('insights-all-dismissed')).toHaveCount(0);

  // the answer to "Can I afford this?" opens under the fields
  await go(page, '/');
  await page.getByRole('button', { name: 'Can I afford this?' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('afford-result')).toHaveCount(0);
  const amount = dialog.locator('input').first();
  await page.waitForTimeout(400);
  const form = await heights(page, '[role="dialog"] .dialog', () => amount.fill('45'), 'place');
  expect(form.seen[0]! - form.seen.at(-1)!).toBeGreaterThan(100); // Phase 57: the sheet makes room for it, upwards
  if (!still) expect(new Set(form.seen).size).toBeGreaterThan(3);
  await expect(dialog.getByTestId('afford-result')).toContainText('Safe to Spend');
  await page.keyboard.press('Escape');

  // What if: a change opens, and closes when it is removed
  await go(page, '/what-if');
  await page.getByTestId('whatif-add').click();
  await dialog.getByTestId('whatif-kind-purchase').click();
  await page.getByTestId('whatif-amount').fill('100');
  await dialog.locator('.btn-primary').last().click();
  await expect(page.getByTestId('whatif-card')).toHaveCount(1);
  await page.waitForTimeout(900); // a press sooner is still the one on Save (lib/clickThrough.ts)
  check(await heights(page, '[data-testid="whatif-changes"]', () => page.getByTestId('whatif-remove').click()), 'closes');
  await expect(page.getByTestId('whatif-empty')).toBeVisible();
  await expect(page.getByTestId('whatif-add')).toBeFocused();
  expect(errors).toEqual([]);
});

test('a row that has opened rests whole: nothing clipped, nothing faint, free to grow', async ({ page }) => {
  await sample(page);
  await go(page, '/what-if');
  for (const [k, amount] of ['100', '40'].entries()) {
    await page.getByTestId('whatif-add').click();
    await page.getByRole('dialog').getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill(amount);
    await page.getByRole('dialog').locator('.btn-primary').last().click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(k + 1);
    await expect.poll(() => page.getByTestId('whatif-card').evaluateAll((cards) => cards.map((e) => { const r = e.parentElement!, c = getComputedStyle(r); return `${c.overflow} ${c.opacity} ${c.position} ${c.transform} ${r.style.height || 'auto'} ${r.clientHeight >= Math.floor(e.getBoundingClientRect().height)}`; })))
      .toEqual(Array(k + 1).fill('visible 1 static none auto true'));
  }
});

const moving = (page: Page) => page.evaluate(() => { const e = document.querySelector('.step-next, .step-back'); return e ? `${e.className} ${getComputedStyle(e).animationName}` : ''; });
const drawn = (page: Page) => page.getByTestId('done-tick').evaluate((e) => [...e.children].map((c) => parseFloat(getComputedStyle(c).strokeDashoffset)));
for (const still of [false, true]) test(`import${still ? ', reduced motion' : ''}: the steps come from their side, and the finished tick is drawn whole`, async ({ page }) => {
  await sample(page, still);
  await go(page, '/import');
  await expect(page.getByTestId('import-file')).toBeAttached();
  expect(await moving(page)).toBe(''); // the page as it opens is simply there
  const next = async () => {
    await page.getByTestId('import-file').setInputFiles(CSV);
    const dates = page.getByLabel('Date format');
    await expect(page.getByTestId('to-review')).toBeVisible();
    if (await dates.count()) await dates.selectOption('MM/DD/YYYY');
    expect(await moving(page)).toBe(still ? 'step-next none' : 'step-next month-next');
    await page.getByTestId('to-review').click();
    await expect(page.getByTestId('commit-import')).toBeVisible();
  };
  await next();
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect.poll(() => moving(page)).toBe(still ? 'step-back none' : 'step-back month-prev');
  await next();
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toBeVisible();
  if (still) expect(await drawn(page)).toEqual([0, 0]);
  else await expect.poll(() => drawn(page)).toEqual([0, 0]);
});

for (const still of [false, true]) test(`a new colour ${still ? 'is there at once with reduced motion' : 'blends in over the page, which can be used meanwhile'}`, async ({ page }) => {
  await page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    (window as W).__blends = 0;
    if (start) document.startViewTransition = ((f: () => void) => { (window as W).__blends!++; return start(f); }) as typeof document.startViewTransition;
  });
  await sample(page, still);
  const blends = () => page.evaluate(() => (window as W).__blends!);
  expect(await blends()).toBe(0); // what was chosen before is simply there
  await go(page, '/settings#preferences');
  const root = page.locator('html');
  await page.getByTestId('look-lagoon').click();
  await page.getByTestId('look-citrus').click(); // before the first has finished
  await expect(root).toHaveAttribute('data-look', 'citrus');
  await expect(page.getByTestId('look-citrus')).toHaveAttribute('aria-pressed', 'true');
  expect(await blends()).toBe(still ? 0 : 2);
  const bg = () => page.evaluate(() => [document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content, getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim()]);
  const [bar, ground] = await bg();
  expect(bar).toBe(ground);
});

test('a message says in its own place what its Undo did, and undoes once (Phase 57)', async ({ page }) => {
  await sample(page);
  await page.getByTestId('upcoming').locator('button.g11-row').first().click();
  await page.getByRole('dialog').getByTestId('save-tx').click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText('Added');
  await toast.evaluate((t) => { (window as unknown as { __toast: Element }).__toast = t; });
  await toast.getByRole('button', { name: 'Undo' }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(toast).toHaveText(/^Undone: Added/);
  await expect(toast).toHaveCount(1);
  expect(await toast.evaluate((t) => t === (window as unknown as { __toast: Element }).__toast)).toBe(true); // the same one, not a second
  await expect(toast.getByRole('button')).toHaveCount(0);
  await expect(page.getByTestId('upcoming').locator('.g11-row')).toHaveCount(3);
  await expect(toast).toHaveCount(0, { timeout: 6000 }); // and then it goes
});
