import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard, toTransactions, addExpense, openFullForm, toEdit, breath, startOver } from './helpers';

/** Phase 47 (owner-approved): a transaction opens as a page to read first; Edit, Split, Notes and Delete are on it. */
const SHOTS = process.env.SHOTS_DIR;
const go = (p: Page, to: string) => p.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to);
async function sample(page: Page, o: { width?: number; height?: number; es?: boolean; scheme?: 'light' | 'dark'; motion?: boolean } = {}) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: o.scheme ?? 'light', reducedMotion: o.motion ? 'no-preference' : 'reduce' });
  await page.setViewportSize({ width: o.width ?? 390, height: o.height ?? 844 });
  if (o.es) await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: o.es ? 'Explorar datos de ejemplo' : 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/transactions');
}
const row = (p: Page, name: string) => p.locator('.tx-main').filter({ hasText: name }).first();
const paper = (p: Page) => p.locator('.paper');

test('the page shows the amount, where it went, what is left in that budget, and what was spent there before', async ({ page }) => {
  await sample(page);
  await row(page, 'Whole Foods').click();
  const d = page.getByRole('dialog', { name: 'Whole Foods' });
  await expect(d).toBeFocused(); // to read: no field, no keyboard
  await expect(d.locator('input, select, textarea')).toHaveCount(0);
  await expect(d.getByTestId('tx-amount')).toHaveText('−$64.12');
  await expect(d).toContainText('Thu, Nov 12');
  await expect(d.locator('dl > div')).toHaveText(['CategoryGroceries', 'AccountVisa Card']);
  // one purchase this month, so the month before says more; the whole history opens under it
  const before = d.getByTestId('tx-before');
  await expect(before).toHaveText('Here in October−$144.15');
  await before.click();
  await expect(d.getByTestId('merchant-month').first()).toContainText('November 2026 so far');
  await expect(d.getByTestId('merchant-month')).toHaveCount(3);
  await before.click();
  await expect(d.getByTestId('merchant-month')).toHaveCount(0);
  // the same figures and the same colour as on Budget
  const b = d.getByTestId('tx-budget');
  await expect(b).toContainText('$333.55 left for Groceries');
  await expect(b).toContainText('of $450.00 this month');
  const mine = await b.evaluate((el) => [el.style.getPropertyValue('--lq'), el.style.getPropertyValue('--fill')]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'Whole Foods')).toBeFocused();
  await go(page, '/budget');
  const tile = page.locator('.ltile').filter({ hasText: 'Groceries' });
  await expect(tile.locator('.col-left')).toContainText('$333.55');
  expect(await tile.evaluate((el) => [el.style.getPropertyValue('--lq'), el.style.getPropertyValue('--fill')])).toEqual(mine);
});

test('an older month names it; income and a transfer have no budget; a scheduled payment says so', async ({ page }) => {
  await sample(page);
  await go(page, '/transactions?q=Whole+Foods&from=2026-10-01&to=2026-10-31');
  await row(page, 'Whole Foods').click();
  await expect(page.getByTestId('tx-before')).toHaveText('Here in October−$144.15');
  await expect(page.getByTestId('tx-budget')).toContainText('of $450.00 in October');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(page, '/transactions');
  await row(page, 'Paycheck').click();
  await expect(paper(page).getByTestId('tx-amount')).toHaveText('+$1,860.00');
  await expect(paper(page).getByTestId('tx-link')).toHaveText('Records the scheduled payment Paycheck due Nov 5.');
  await expect(paper(page).getByTestId('tx-before')).toContainText('Received in October');
  await expect(paper(page).getByTestId('tx-budget')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openFullForm(page, () => page.locator('.appbar-add').click());
  await page.getByRole('button', { name: 'Transfer', exact: true }).or(page.getByRole('radio', { name: 'Transfer', exact: true })).first().click();
  await page.getByTestId('amount').fill('25');
  await page.getByLabel('To account').selectOption({ label: 'Visa Card (card payment)' });
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await breath(page); // the new row lies where Save was
  await row(page, 'To Visa Card').click();
  await expect(paper(page).locator('dt')).toHaveText(['From account', 'To account']);
  await expect(paper(page).locator('dd')).toHaveText(['Everyday Checking', 'Visa Card']);
  await expect(paper(page).getByTestId('tx-budget')).toHaveCount(0);
  await expect(paper(page).locator('.txp-acts button')).toHaveText(['Edit', 'Delete']); // a transfer has no parts and no notes field
});

test('Edit, Cancel back to the page, Save: a new amount; Notes and Split start where they say; Delete can be undone', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await addExpense(page, '60', 'Corner Market');
  await page.setViewportSize({ width: 390, height: 844 });
  await toTransactions(page);
  const open = async () => { await row(page, 'Corner Market').click(); await expect(paper(page)).toBeVisible(); };
  await open();
  await toEdit(page, 'Corner Market');
  await page.getByTestId('amount').fill('99');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Corner Market' }).getByTestId('tx-amount')).toHaveText('−$60.00'); // nothing saved
  await breath(page);
  await toEdit(page, 'Corner Market');
  await page.getByTestId('amount').fill('70');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // done: straight back to the list
  await expect(row(page, 'Corner Market')).toContainText('$70.00');
  await expect(row(page, 'Corner Market')).toBeFocused();

  await open();
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(page.getByLabel('Notes')).toBeFocused();
  await page.keyboard.type('Birthday dinner');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await open();
  await expect(page.getByTestId('tx-notes')).toContainText('Birthday dinner');

  await page.getByRole('button', { name: 'Split', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Edit transaction' });
  const parts = form.locator('.field').filter({ hasText: 'Split across categories' });
  await expect(parts.locator('select')).toHaveCount(2);
  await expect(parts.locator('select').first()).toBeFocused();
  await parts.locator('select').nth(0).selectOption({ label: 'Groceries' });
  await parts.locator('select').nth(1).selectOption({ label: 'Dining out' });
  await parts.locator('input').nth(0).fill('50');
  await parts.locator('input').nth(1).fill('20');
  await form.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await open();
  await expect(paper(page).locator('dl > div').nth(0)).toContainText('Groceries−$50.00');
  await expect(paper(page).locator('dl > div').nth(1)).toContainText('Dining out−$20.00');

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'Corner Market')).toHaveCount(0);
  await breath(page); // the page has just closed under this press
  await page.locator('.toast').filter({ hasText: 'Transaction deleted' }).getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Corner Market')).toContainText('$70.00');
});

test('dated ahead: said on the page, and not taken from the budget yet', async ({ page }) => {
  await sample(page);
  await openFullForm(page, () => page.locator('.appbar-add').click());
  await page.getByTestId('amount').fill('40');
  await page.getByTestId('merchant').fill('Farm box');
  await page.getByLabel('Category').selectOption({ label: 'Groceries' });
  await page.getByLabel('Date', { exact: true }).fill('2026-11-20');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await breath(page); // the new row lies where Save was
  await row(page, 'Farm box').click();
  await expect(page.getByTestId('tx-ahead')).toHaveText('Dated in the future: it counts toward your balance on Nov 20.');
  await expect(page.getByTestId('tx-budget')).toContainText('$333.55 left');
  await expect(page.getByTestId('tx-before')).toHaveCount(0); // never bought there before
});

test('on a computer: a panel; double-click, Enter and E still go straight to the form', async ({ page }) => {
  await sample(page, { width: 1280, height: 900 });
  const name = page.locator('table.data').getByRole('button', { name: 'Whole Foods', exact: true }).first();
  await name.click();
  const box = (await paper(page).boundingBox())!;
  expect(box.width).toBe(440);
  expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThan(2);
  for (const k of ['n', '?', '2']) await page.keyboard.press(k); // the app's shortcuts wait behind it
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page).toHaveURL(/\/transactions/);
  await page.mouse.click(20, 450); // beside it
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(name).toBeFocused();
  await page.locator('table.data tbody tr').first().locator('.col-acct').dblclick();
  await expect(page.getByRole('dialog', { name: 'Edit transaction' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0); // it did not come from the page
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Edit transaction' })).toBeVisible();
});

test.describe('pulled down', () => {
  test.use({ hasTouch: true });
  const pull = async (page: Page, from: number, by: number, ms: number) => {
    const c = await page.context().newCDPSession(page);
    const at = (type: string, y?: number) => c.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: y === undefined ? [] : [{ x: 120, y }] });
    await at('touchStart', from);
    for (let i = 1; i <= 8; i++) { await at('touchMove', from + (by * i) / 8); await page.waitForTimeout(ms / 8); }
    return { up: () => at('touchEnd') };
  };
  test('it follows the finger, slides back from a short pull, closes from a long one, and scrolls when read further down', async ({ page }) => {
    await sample(page, { height: 640 });
    await row(page, 'Whole Foods').click();
    const top = async () => Math.round((await paper(page).boundingBox())!.y);
    const rest = await top();
    let f = await pull(page, 150, 100, 400);
    expect((await top()) - rest).toBeGreaterThan(70); // under the finger
    expect((await top()) - rest).toBeLessThanOrEqual(100);
    await page.waitForTimeout(150); // held still: not thrown
    await f.up();
    await expect.poll(top).toBe(rest);
    // reading further down: the same movement scrolls, the page stays
    await page.getByTestId('tx-before').click();
    const scroller = page.locator('.paper-scroll');
    await scroller.evaluate((el) => { el.scrollTop = 200; });
    f = await pull(page, 300, 120, 200);
    expect(await top()).toBe(rest);
    await f.up();
    await scroller.evaluate((el) => { el.scrollTop = 0; });
    await page.waitForTimeout(600);
    // Phase 57 (owner): it rests half-way after a long pull, and goes from there with one more
    f = await pull(page, 150, 300, 600);
    await page.waitForTimeout(150);
    await f.up();
    await expect.poll(async () => Math.abs((await top()) - 640 * 0.45)).toBeLessThanOrEqual(24);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(400);
    f = await pull(page, 330, 220, 300);
    await f.up();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
  test('a short, quick flick closes it at once', async ({ page }) => {
    // on the real clock: with a fixed one nothing is ever fast
    await page.setViewportSize({ width: 390, height: 640 });
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).first().click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
    await go(page, '/transactions');
    await page.locator('.tx-main').first().click();
    await expect(paper(page)).toBeVisible();
    await page.waitForTimeout(300);
    // with times of its own: how fast it was is what counts, not how fast this machine sends it
    const c = await page.context().newCDPSession(page), t0 = Date.now() / 1000;
    const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', i: number) => c.send('Input.dispatchTouchEvent', { type, timestamp: t0 + i * 0.016, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y: 150 + i * 24 }] });
    await at('touchStart', 0);
    for (let i = 1; i <= 5; i++) await at('touchMove', i);
    await at('touchEnd', 5.2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('it slides up and goes back down the same way, and can be turned round on the way; with less motion it only fades', async ({ page }) => {
  await sample(page, { motion: true });
  // its own clock, not the machine's: caught as it is put on the page
  await page.evaluate(() => {
    new MutationObserver(() => {
      const el = document.querySelector('.sheet') as HTMLElement | null;
      const a = el?.getAnimations().find((x) => (x as CSSTransition).transitionProperty === 'transform');
      if (!el || !a || el.dataset.seen) return;
      el.dataset.seen = '1';
      a.pause();
      const y = (t: number) => { a.currentTime = t; return el.getBoundingClientRect().top; };
      (window as unknown as { seen: number[] }).seen = [y(0), y(150), Number(a.effect!.getComputedTiming().endTime)];
      a.play();
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await row(page, 'Whole Foods').click();
  await expect(paper(page)).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { seen?: number[] }).seen);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen[0]).toBeGreaterThanOrEqual(840); // from under the screen
  expect(seen[1]!).toBeLessThan(400);
  expect(seen[2]!).toBeLessThanOrEqual(460);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await row(page, 'Whole Foods').click();
  await expect(paper(page)).toBeVisible();
  const still = await page.locator('.sheet').evaluate((el) => ({ at: getComputedStyle(el).transform, moving: el.getAnimations().map((a) => (a as CSSTransition).transitionProperty) }));
  expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(still.at); // in its place from the first moment
  expect(still.moving).not.toContain('transform');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const [name, width, height, scheme, es] of [['phone', 390, 844, 'light', false], ['dark', 390, 844, 'dark', false], ['small-es', 320, 640, 'light', true], ['desktop-es', 1280, 800, 'dark', true]] as const) {
  test(`fits and reads: ${name}`, async ({ page }) => {
    await sample(page, { width, height, es, scheme });
    await (width < 761 ? row(page, 'Whole Foods') : page.locator('table.data .btn-link').filter({ hasText: 'Whole Foods' }).first()).click();
    await page.waitForTimeout(250);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/47-${name}.png` });
    if (es) {
      await expect(page.getByTestId('tx-before')).toHaveText('Aquí en octubre−$144.15');
      await expect(page.getByTestId('tx-budget')).toContainText('restantes para Supermercado');
      await expect(paper(page).locator('.txp-acts button')).toHaveText(['Editar', 'Dividir', 'Notas', 'Eliminar']);
    }
    await page.getByTestId('tx-before').click();
    const m = await paper(page).evaluate((el) => {
      const s = el.querySelector('.paper-scroll')!, acts = [...el.querySelectorAll('.txp-acts button, .dlg-close, .txp-before > button')];
      s.scrollTop = 1e6;
      const last = [...s.children].filter((x) => (x as HTMLElement).offsetHeight > 0).at(-1)!.getBoundingClientRect().bottom;
      return { side: s.scrollWidth - s.clientWidth, page: document.documentElement.scrollWidth - innerWidth, clear: el.querySelector('.txp-acts')!.getBoundingClientRect().top - last,
        inside: acts.every((b) => { const r = b.getBoundingClientRect(), p = el.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; }),
        small: acts.filter((b) => b.getBoundingClientRect().height < 44).length,
        text: Math.min(...[...el.querySelectorAll('*')].filter((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize))) };
    });
    expect(m).toMatchObject({ side: 0, page: 0, inside: true, small: 0 });
    expect(m.clear).toBeGreaterThanOrEqual(8); // read to the end, nothing is left under the buttons
    expect(m.text).toBeGreaterThanOrEqual(13);
  });
}
