import { expect, test, type Page } from './test';
import { lowestContrast, startOver, uncovered } from './helpers';

/** Phase 64 (owner): the loose ends before the Low tier, and L13 to L17 of the QA review. */
const go = async (page: Page, path: string) => { await uncovered(page); await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path); };
async function sample(page: Page, path = '/', width = 390, day = '2026-12-26T15:00:00') {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date(day));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  if (path !== '/') await go(page, path);
}
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const openGroup = async (page: Page) => { const b = page.getByTestId('plan-fold-bills'); if ((await b.count()) && (await b.getAttribute('aria-expanded')) === 'false') await b.click(); await expect(page.getByRole('button', { name: 'Delete Electricity' })).toBeVisible(); };

for (const [path, name, title] of [['/settings#accounts', 'Add account', 'Add account'], ['/transactions', 'Add Transaction', 'Add Transaction']] as const)
  test(`a double tap on ${name} (${path}) leaves its form open; a tap beside it later closes it`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).first().click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
    await go(page, path);
    const b = page.getByRole('button', { name }).first();
    await expect(b).toBeVisible();
    await page.waitForTimeout(900);
    const box = (await b.boundingBox())!, cdp = await context.newCDPSession(page);
    const at = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
    const tap = async (p: { x: number; y: number }[]) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p }); await page.waitForTimeout(20); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    await tap(at);
    await page.waitForTimeout(250);
    await tap(at);
    await page.waitForTimeout(1000);
    const form = page.getByRole('dialog', { name: title });
    await expect(form).toBeVisible();
    const top = (await form.boundingBox())!.y;
    if (top > 40) { await tap([{ x: 195, y: top / 2 }]); await expect(form).toHaveCount(0); }
    await context.close();
  });

test('a bill moved from far away: the figure says why it is lower, on Home and in Why this number?, and the row says where it was', async ({ page }) => {
  await sample(page, '/planning');
  await page.getByRole('button', { name: 'Planned expense' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('Insurance');
  await form.getByRole('textbox', { name: 'Amount' }).fill('300');
  await form.locator('input[type=date]').fill('2027-02-09');
  await form.getByTestId('recurring-save').click();
  await expect(form).toHaveCount(0);
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$971.23');
  await expect(page.getByTestId('sts-notice')).toHaveCount(0);
  await go(page, '/planning');
  await page.getByTestId('tl-more').click();
  await page.getByRole('button', { name: 'Actions for Insurance' }).click();
  await page.getByRole('menuitem', { name: 'Move date' }).click();
  await page.getByRole('dialog').getByLabel('New date').fill('2026-12-29');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('tl-moved').first()).toHaveText('moved from Feb 9');
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$671.23');
  const why = 'This is $300.00 lower than earlier versions of Clarity showed. They left out Insurance (moved from Feb 9 to Dec 29) by mistake; it is counted now.';
  await expect(page.getByTestId('sts-notice')).toHaveText(why);
  const [told, figure] = [(await page.getByTestId('sts-notice').boundingBox())!, (await page.getByTestId('safe-to-spend').boundingBox())!];
  expect(told.y - (figure.y + figure.height)).toBeLessThan(40); // right under the figure it is about
  for (const width of [360, 390, 440]) { await page.setViewportSize({ width, height: 844 }); expect(await wide(page)).toBeLessThanOrEqual(0); }
  await page.getByTestId('why-sts').click();
  await expect(page.getByTestId('explain-notice')).toHaveText(why);
});

for (const scheme of ['light', 'dark'] as const)
  test(`L13: what the labels mean opens by touch and by keyboard, and can be read (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await sample(page, '/', 390, '2026-12-12T15:00:00');
    const line = page.getByTestId('status-help');
    await line.click();
    await expect(page.getByTestId('status-help-in')).toContainText('The amount is an estimate. Counted in projections; record the real amount when it happens.');
    await line.press('Enter');
    await expect(page.getByTestId('status-help-in')).toHaveCount(0);
    await line.press('Enter');
    await page.getByTestId('status-help-in').scrollIntoViewIfNeeded();
    for (const t of await lowestContrast(page, '[data-testid=status-help], [data-testid=status-help-in] dd')) expect(t.low, t.text ?? '').toBeGreaterThanOrEqual(4.5);
    await go(page, '/planning');
    await page.getByTestId('tl-label-help').click();
    await expect(page.getByTestId('tl-label-help-in')).toContainText('Scheduled');
    // no text under 13 px but the bar's names
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && e.getBoundingClientRect().width > 2 && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent));
    expect(small).toEqual([]);
  });

test('L13: marking the only estimated bill paid does not take the line away from under the finger', async ({ page }) => {
  await sample(page, '/', 390, '2026-12-24T10:00:00');
  await expect(page.getByTestId('status-help')).toBeVisible();
  await page.getByTestId('upcoming').locator('button.g11-row').first().click();
  const form = page.getByRole('dialog');
  if (!(await form.getByLabel('Amount').inputValue())) await form.getByLabel('Amount').fill('20');
  await form.getByTestId('save-tx').click();
  await expect(page.getByTestId('upcoming')).not.toContainText('estimated');
  await expect(page.getByTestId('status-help')).toBeVisible();
});

test('L14: every button for a finger is at least 44 px, and what deletes stands apart and asks first', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  for (const path of ['/', '/transactions', '/planning', '/budget', '/reports', '/capture', '/import', '/net-worth', '/settings#accounts', '/settings#categories', '/settings#preferences', '/settings#security', '/settings#backup', '/settings#data']) {
    if (path.includes('#')) await go(page, '/settings');
    await go(page, path);
    await page.waitForTimeout(500);
    if (path === '/planning') await openGroup(page);
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main select, main summary, main .btn')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || getComputedStyle(e).visibility === 'hidden' || e.closest('[aria-hidden=true]')) return false;
      let [w, h] = [r.width, r.height];
      for (const part of ['::before', '::after']) { const s = getComputedStyle(e, part); if (s.content !== 'none' && s.position === 'absolute') { w += Math.max(0, -parseFloat(s.left)) + Math.max(0, -parseFloat(s.right)); h += Math.max(0, -parseFloat(s.top)) + Math.max(0, -parseFloat(s.bottom)); } }
      return w < 43.5 || h < 43.5;
    }).map((e) => `${e.getAttribute('aria-label') ?? e.textContent} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
    expect(small, path).toEqual([]);
    expect(await wide(page), path).toBeLessThanOrEqual(0);
  }
  for (const [path, edit, gone] of [['/settings#accounts', /^Edit /, /^Archive /], ['/settings#categories', /^Rename /, /^Archive /], ['/planning', /^Pause /, /^Delete /]] as const) {
    await go(page, path);
    if (path === '/planning') await openGroup(page);
    const [a, b] = [(await page.getByRole('button', { name: edit }).first().boundingBox())!, (await page.getByRole('button', { name: gone }).first().boundingBox())!];
    expect(b.x - (a.x + a.width), path).toBeGreaterThanOrEqual(14);
  }
  await page.getByRole('button', { name: 'Delete Electricity' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete Electricity?' });
  await expect(ask).toContainText('Past transactions are kept.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Delete Electricity' })).toBeVisible();
  await context.close();
});

test('L15: the terms are explained where they are used; the checks are under Advanced, in plain words, with a way back', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('sts-means')).toHaveText('What you can spend after the bills ahead, keeping $200.00 in reserve.');
  await go(page, '/planning');
  await expect(page.getByText('Projected available cash at the end of Dec 31: what you have now, plus the income and minus the bills scheduled up to then.')).toBeVisible();
  await page.getByTestId('plan-fold-transfers').click();
  await expect(page.getByTestId('full-balance-note')).toHaveText('Full balance: pays off everything owed on the card that day.');
  await go(page, '/settings#data');
  await expect(page.getByRole('button', { name: 'Run the check' })).toHaveCount(0);
  await page.getByTestId('advanced').press('Enter');
  await page.getByRole('button', { name: 'Run the check' }).click();
  await expect(page.getByTestId('selftest-status')).toContainText('All checks passed', { timeout: 30_000 });
  await expect(page.locator('main')).not.toContainText(/Mozilla|user.?agent|IndexedDB|Argon2|AES/i);
  await page.getByTestId('selftest-details').click();
  await expect(page.getByTestId('selftest-agent')).toContainText('Mozilla');
  await page.getByTestId('page-back').click();
  await expect(page).toHaveURL(/\/settings#data$/);
  await go(page, '/privacy');
  await expect(page.locator('main')).not.toContainText(/IndexedDB|Argon2|AES-256|Content Security/);
  await page.getByTestId('privacy-methods').click();
  await expect(page.getByTestId('privacy-methods-in')).toContainText('AES-256-GCM');
});

test('L16: what is off in the sample says so beside it, and a made-up statement can be imported there', async ({ page }) => {
  await sample(page, '/settings#security');
  for (const [path, n] of [['/settings#security', 2], ['/settings#backup', 2], ['/settings#data', 1]] as const) {
    await go(page, '/settings');
    await go(page, path);
    const off = page.locator('main button:disabled:visible');
    await expect(off).toHaveCount(n);
    for (const b of await off.all()) {
      const note = page.locator(`#${await b.getAttribute('aria-describedby')}`);
      await expect(note).toBeVisible();
      await expect(note).toHaveText('Not available in sample data.');
    }
  }
  await go(page, '/capture');
  await page.locator('textarea').fill('Spent 23.50 at Target yesterday');
  await page.getByRole('button', { name: 'Prepare' }).click();
  await expect(page.locator('#off-approve')).toContainText('Not available in sample data.');
  await expect(page.locator('.draft-foot').getByText('Not available in sample data.')).toBeVisible();
  await go(page, '/import');
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download it as CSV' }).click();
  expect((await file).suggestedFilename()).toBe('sample-statement.csv');
  await page.getByRole('button', { name: 'Use the sample statement' }).click();
  await page.getByRole('button', { name: /Review/ }).first().click();
  await expect(page.locator('main')).toContainText('City Library fine');
  await expect(page.locator('main').getByText(/duplicate/i).first()).toBeVisible();
  expect(await wide(page)).toBeLessThanOrEqual(0);
});

test('L17: one tap clears every filter; Set budget is filled in and saves only with Save', async ({ page }) => {
  await sample(page, '/transactions');
  const rows = page.locator('main').getByRole('button', { name: /Trader Joe/ });
  await expect(rows.first()).toBeVisible();
  await page.locator('#tx-search').fill('zzzz');
  await expect(page.getByText('No transactions match these filters')).toBeVisible();
  await page.getByTestId('tx-clear-all').click();
  await expect(page.locator('#tx-search')).toHaveValue('');
  await expect(rows.first()).toBeVisible();
  await go(page, '/budget');
  const before = await page.getByTestId('budget-total').innerText();
  const row = page.getByTestId('budget-cat_health');
  const set = row.getByRole('button', { name: 'Set budget for Health' });
  await set.click();
  const field = row.getByRole('textbox', { name: 'Monthly budget for Health' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('18.99');
  await row.getByRole('button', { name: 'Cancel' }).click();
  await expect(set).toBeFocused();
  await set.click();
  await go(page, '/'); // left without saving: nothing was set
  await go(page, '/budget');
  await expect(page.getByTestId('budget-total')).toHaveText(before);
  await set.click();
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Budgets' }).getByTestId('budget-cat_health')).toBeVisible();
  await expect(page.getByTestId('budget-total')).not.toHaveText(before);
});
