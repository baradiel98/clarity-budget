import { expect, test, type Browser, type Page } from './test';
import { fresh, onboard, startOver, toDashboard } from './helpers';

/** Phase 63 (owner): nothing saved out of sight, and nothing undone by the second half of a double tap. */
const PASSED = 'That date has passed. Choose today or a future date, or record it as a transaction instead.';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);

async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/planning');
}
const figure = async (page: Page) => { await go(page, '/'); const t = (await page.getByTestId('safe-to-spend').innerText()).match(/\$[\d,]+\.\d\d/)![0]; await go(page, '/planning'); return t; };

test('a planned expense on a day that has passed is refused in plain words, and nothing is saved', async ({ page }) => {
  await sample(page);
  expect(await figure(page)).toBe('$971.23');
  await page.getByRole('button', { name: 'Planned expense' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('Test tires');
  await form.getByRole('textbox', { name: 'Amount' }).fill('300');
  for (const day of ['2026-12-20', '2026-12-25']) {
    await form.locator('input[type=date]').fill(day);
    await form.getByTestId('recurring-save').click();
    await expect(form.getByText(PASSED)).toBeVisible();
    await expect(form.locator('input[type=date]')).toHaveAttribute('aria-invalid', 'true');
  }
  for (const width of [360, 390, 440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await form.locator('input[type=date]').fill('2026-12-30'); // the words go once the day is right
  await expect(form.getByText(PASSED)).toHaveCount(0);
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(form).toHaveCount(0);
  expect(await figure(page)).toBe('$971.23');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText('Test tires')).toHaveCount(0);
});

test('one-time income, a bill, and an end before the first day are refused too; a past "next date" is not lost', async ({ page }) => {
  await sample(page);
  for (const [group, name] of [['Income', 'Bonus'], ['Bills & subscriptions', 'Dentist'], ['Transfers & savings', 'Trip']] as const) {
    await page.locator('section').filter({ has: page.getByRole('heading', { name: group, exact: true }) }).getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Name').fill(name);
    if (group.startsWith('Transfers')) await form.getByLabel('To account').selectOption({ index: 1 });
    await form.getByRole('textbox', { name: 'Amount' }).fill('50');
    await form.getByLabel('How often').selectOption('once');
    await form.getByLabel('Date', { exact: true }).fill('2026-12-20');
    await form.getByTestId('recurring-save').click();
    await expect(form.getByText(PASSED)).toBeVisible();
    await form.getByLabel('How often').selectOption('monthly');
    await form.getByLabel('Next date').fill('2027-01-20');
    await form.getByLabel('Ends (optional)').fill('2027-01-05');
    await form.getByTestId('recurring-save').click();
    await expect(form.getByText('This would end before its next date, Jan 20. Choose a later date, or leave it empty.')).toBeVisible();
    await form.getByLabel('Ends (optional)').fill('');
    await form.getByLabel('Next date').fill('2026-12-20'); // every month on the 20th: the next one is shown before and after saving
    await expect(form.getByTestId('schedule-preview')).toContainText('Jan 20');
    await form.getByTestId('recurring-save').click();
    await expect(form).toHaveCount(0);
    await expect(page.locator('.item-row').filter({ hasText: name })).toContainText('next Jan 20');
    await page.waitForTimeout(900);
  }
});

test('moving one date into the past is refused', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: /^Actions for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Move date' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('New date').fill('2026-12-01');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText(PASSED)).toBeVisible();
});

test('setup refuses a first bill whose due date has passed', async ({ page }) => {
  await fresh(page);
  await onboard(page, { refusedBillDate: '2026-09-02' }); // Rent, then given Oct 1
  await toDashboard(page);
  await go(page, '/planning');
  await expect(page.getByText('Rent', { exact: true }).first()).toBeVisible();
});

/** Real touches, by the browser's own clock: in a test vault (sample data never saves from Capture) or in the sample. */
async function phone(browser: Browser, inSample = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto('/');
  if (inSample) {
    await page.getByRole('button', { name: 'Explore sample data' }).first().click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  } else {
    await onboard(page, { realClock: true, withBill: false });
    await toDashboard(page);
  }
  const cdp = await context.newCDPSession(page);
  const touch = async (x: number, y: number, moments: number[], rate: number) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const sent: Promise<unknown>[] = [], start = Date.now();
    const until = async (ms: number) => { const left = start + ms - Date.now(); if (left > 0) await new Promise((r) => setTimeout(r, left)); };
    for (const m of moments) {
      await until(m); sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }));
      await until(m + 25); sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    }
    await Promise.all(sent);
    await page.waitForTimeout(rate > 1 ? 1500 : 700);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  };
  /** Its middle, with the button low on the screen, where the message comes in. */
  const low = async (name: string) => {
    const b = page.getByRole('button', { name, exact: true }).first();
    await page.locator('.capture').evaluate((el) => { (el as HTMLElement).style.paddingTop = ''; });
    await b.evaluate((e) => { const el = document.querySelector<HTMLElement>('.capture')!; scrollTo(0, 0); el.style.paddingTop = `${Math.max(0, 703 - e.getBoundingClientRect().top)}px`; scrollBy(0, e.getBoundingClientRect().top - 703); });
    await page.waitForTimeout(400);
    const box = (await b.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  return { page, touch, low, done: () => context.close() };
}
const transactions = async (page: Page) => { await go(page, '/transactions'); await page.waitForTimeout(400); const n = await page.locator('.tx-main').count(); await go(page, '/capture'); return n; };

for (const rate of [1, 6]) {
  test(`a double tap on Approve saves once and never reaches Undo (${rate === 1 ? 'normal speed' : 'a phone 6 times slower'})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { page, touch, low, done } = await phone(browser);
    await go(page, '/capture');
    let n = 0;
    for (const moments of [[0], [0, 120], [0, 250], [0, 500], [0, 900], [0, 200, 400]]) {
      await page.getByTestId('capture-text').fill(`Today $${11 + n} at Cafe for coffee`);
      await page.getByTestId('capture-read').click();
      await expect(page.getByTestId('draft')).toHaveCount(1);
      await page.waitForTimeout(500);
      await touch(...await low('Approve'), moments, rate);
      n++;
      await expect(page.getByTestId('capture-saved')).toContainText(`Saved ${n} transaction${n === 1 ? '' : 's'} from Capture.`);
      await expect(page.locator('.toast')).toContainText('Saved 1 transaction');
      await expect(page.getByTestId('draft')).toHaveCount(0);
      expect(await transactions(page), `taps at ${moments.join(', ')} ms`).toBe(n);
      await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15_000 });
    }
    await done();
  });
}

test('Undo after Approve still works, puts the draft back, and the page stops saying it was saved', async ({ browser }) => {
  test.setTimeout(90_000);
  const { page, touch, low, done } = await phone(browser);
  await go(page, '/capture');
  await page.getByTestId('capture-text').fill('Today $14 at Cafe, $25 at Bakery');
  await page.getByTestId('capture-read').click();
  await expect(page.getByTestId('draft')).toHaveCount(2);
  await page.waitForTimeout(500);
  await touch(...await low('Approve'), [0, 200], 1); // the next draft slides up into its place: it must not be approved too
  await expect(page.getByTestId('draft')).toHaveCount(1);
  expect(await transactions(page)).toBe(1);
  // Phase 64: the message has come to rest, however long that takes here, and has been still for longer than the guard asks (600 ms)
  await page.waitForFunction(() => { const w = window as unknown as { was?: string; at?: number }, r = document.querySelector('.toast')?.getBoundingClientRect(), now = r ? `${r.x},${r.y},${r.height}` : ''; if (now !== w.was) { w.was = now; w.at = performance.now(); } return !!now && performance.now() - w.at! > 900; }, undefined, { polling: 'raf' });
  const undo = (await page.locator('.toast').getByRole('button', { name: 'Undo' }).boundingBox())!;
  await touch(undo.x + undo.width / 2, undo.y + undo.height / 2, [0], 1); // read, and pressed once more: that is an answer
  await expect(page.locator('.toast')).toContainText('Undone: Captured 1');
  await expect(page.getByTestId('draft')).toHaveCount(2);
  await expect(page.getByTestId('capture-saved')).toHaveCount(0);
  expect(await transactions(page)).toBe(0);
  // approved again, then deleted in Transactions: the note goes with it
  await page.getByTestId('approve-all').click();
  await expect(page.getByTestId('capture-saved')).toContainText('Saved 2 transactions from Capture.');
  await page.waitForTimeout(900);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('draft')).toHaveCount(2);
  await expect(page.getByTestId('capture-saved')).toHaveCount(0);
  await done();
});

for (const rate of [1, 6]) {
  test(`a double tap on a bill's Delete or Pause never reaches the next bill, nor turns it back (${rate === 1 ? 'normal speed' : 'a phone 6 times slower'})`, async ({ browser }) => {
    const { page, touch, done } = await phone(browser, true);
    await go(page, '/planning');
    const group = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Bills & subscriptions/ }) }).locator('.plan-fold').first();
    if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
    const press = async (name: string) => {
      const b = page.getByRole('button', { name, exact: true });
      await b.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(700);
      const box = (await b.boundingBox())!;
      await touch(box.x + box.width / 2, box.y + box.height / 2, [0, 250], rate);
    };
    await press('Pause Phone');
    await expect(page.getByRole('button', { name: 'Resume Phone' })).toBeVisible();
    await press('Delete Electricity');
    // Phase 64: Delete asks first; the double tap neither answers for the person nor closes the question
    await expect(page.getByRole('dialog', { name: 'Delete Electricity?' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Delete (Rent|Electricity|Phone|Streaming)$/, includeHidden: true })).toHaveCount(4);
    const yes = (await page.getByTestId('delete-item-confirm').boundingBox())!;
    await touch(yes.x + yes.width / 2, yes.y + yes.height / 2, [0, 250], rate);
    await expect(page.locator('.toast')).toContainText('Electricity deleted.');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Delete (Rent|Electricity|Phone|Streaming)$/ })).toHaveCount(3);
    await done();
  });
}
