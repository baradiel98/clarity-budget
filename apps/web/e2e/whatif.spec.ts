import { expect, test, type Page } from '@playwright/test';
import { buildDemoWorkspace, simulate, whatIfRecordLabel, type ScenarioEdit } from '@clarity/data';
import { formatCents } from '@clarity/shared';
import { fresh, leaveAnyway, onboard, toDashboard, openFullForm, startOver } from './helpers';

/**
 * Phase 5B.2: the What-if screen through the real UI (production build, Chromium). Expected figures come from the
 * same sample workspace run through `simulate()` here in Node (the API the screen must use), plus hand-checked
 * relations (a $100 purchase posted today lowers Safe to Spend by exactly $100 when the low point is later).
 */
const CLOCK = new Date('2026-11-13T10:00:00');
const TODAY = '2026-11-13';
const demo = () => buildDemoWorkspace(TODAY, CLOCK.getTime());
const fmt = (c: number) => formatCents(c, 'USD');

async function sample(page: Page, opts: { width?: number; scheme?: 'light' | 'dark' } = {}) {
  await page.clock.setFixedTime(CLOCK);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: opts.scheme ?? 'light' });
  await page.setViewportSize({ width: opts.width ?? 1440, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
async function openWhatIf(page: Page) {
  await go(page, '/planning');
  await page.getByTestId('whatif-entry').click();
  await expect(page.getByTestId('whatif-banner')).toContainText('nothing here is saved');
  await expect(page.getByTestId('whatif-baseline')).toBeVisible();
}
async function addChange(page: Page, kind: string, fill: (page: Page) => Promise<void>) {
  await page.getByTestId('whatif-add').click();
  await page.getByTestId(`whatif-kind-${kind}`).click();
  await fill(page);
  await page.getByTestId('whatif-save').click();
  await page.waitForTimeout(900); // the next press is a new one (lib/clickThrough.ts)
}
const row = (page: Page, key: string) => page.getByTestId(`whatif-row-${key}`);
/** The API's own result for the same scenario on the same sample data. */
function expected(edits: ScenarioEdit[]) {
  const r = simulate(demo(), TODAY, CLOCK.getTime(), edits);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r;
}

test.describe('5B.2 What-if', () => {
  test('entry from Planning; a purchase posted today: figures equal simulate(); today\'s start and live announcement; labels everywhere', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
    await addChange(page, 'purchase', async (p) => {
      await p.getByTestId('whatif-amount').fill('100');
      await p.getByTestId('whatif-label').fill('Shoes');
      await expect(p.getByTestId('whatif-status')).toHaveValue('confirmed'); // D3: posted by default, today only
    });
    const checking = demo().settings.defaultAccountId ?? demo().accounts.find((a) => a.spendable)!.id;
    const r = expected([{ id: 'w1', kind: 'purchase', accountId: checking, date: TODAY, amountCents: 10000, label: whatIfRecordLabel('Shoes', 'purchase'), status: 'confirmed' }]);
    await expect(row(page, 'sts').getByTestId('before')).toHaveText(fmt(r.diff.safeToSpend.cents.before));
    await expect(row(page, 'sts').getByTestId('after')).toHaveText(fmt(r.diff.safeToSpend.cents.after));
    expect(r.diff.safeToSpend.cents.before).toBe(242142); // $2,421.42 before the sample-data id fix (Nov 11 coffee on the card)
    expect(r.diff.safeToSpend.deltaCents).toBe(-10000); // hand check: the low point is after today
    await expect(row(page, 'sts').getByTestId('delta')).toHaveText('−$100.00');
    await expect(row(page, 'monthEnd').getByTestId('after')).toHaveText(fmt(r.diff.monthEnd.after));
    // the engine gives no difference for the low point, so none is shown (the UI never subtracts)
    await expect(row(page, 'low').getByTestId('delta')).toHaveText('Changed');
    await expect(page.getByTestId('whatif-today-start')).toContainText('Includes 1 what-if change recorded today');
    await expect(page.getByTestId('whatif-live')).toHaveText(`With these changes, Safe to Spend would be ${fmt(r.diff.safeToSpend.cents.after)}, down $100.00.`);
    await expect(page.getByTestId('whatif-badge')).toHaveText('What-if · Posted today');
    // Day details for the what-if version: the engine's explanation of the temporary copy, titled as a what-if
    await page.getByTestId('whatif-day-details').first().click();
    await expect(page.getByRole('dialog')).toContainText('What-if:');
    await page.keyboard.press('Escape');
    // the real app is unchanged: Home and Transactions show no what-if record
    await leaveAnyway(page, /Discard/i, () => go(page, '/'));
    await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
    await go(page, '/transactions');
    await expect(page.locator('body')).not.toContainText('What-if');
  });

  test('all six edit types: income pending (not spendable), transfer, skip, move, change amount; edit, remove, start over', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await addChange(page, 'income', async (p) => {
      await p.getByTestId('whatif-amount').fill('500');
      await p.getByTestId('whatif-label').fill('Bonus');
      await p.getByTestId('whatif-status').selectOption('pending');
    });
    await expect(page.getByTestId('whatif-badge')).toHaveText('What-if · Pending');
    await expect(page.getByTestId('whatif-pending-note')).toBeVisible();
    await expect(row(page, 'sts').getByTestId('delta')).toHaveText('$0.00'); // pending money in isn't spendable
    // a planned (future) change offers no posted/pending choice (D3)
    await addChange(page, 'transfer', async (p) => {
      await p.getByTestId('whatif-amount').fill('50');
      await p.getByTestId('whatif-date').fill('2026-11-20');
      await expect(p.getByTestId('whatif-status')).toHaveCount(0);
    });
    await expect(page.getByTestId('whatif-badge').nth(1)).toHaveText('What-if · Planned Nov 20');
    for (const kind of ['skip', 'move', 'setAmount'] as const) {
      await addChange(page, kind, async (p) => {
        const sel = p.getByTestId('whatif-occurrence');
        const values = await sel.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
        await sel.selectOption(values[kind === 'skip' ? 0 : kind === 'move' ? 1 : 2]!);
        if (kind === 'move') await p.getByTestId('whatif-newdate').fill('2026-11-28');
        if (kind === 'setAmount') await p.getByTestId('whatif-amount').fill('12.34');
      });
    }
    await expect(page.getByTestId('whatif-card')).toHaveCount(5);
    await expect(page.getByTestId('whatif-badge').filter({ hasText: 'Scheduled item' })).toHaveCount(3);
    // edit the income: change it to posted; it replaces the same card
    await page.getByTestId('whatif-edit').first().click();
    await page.getByTestId('whatif-status').selectOption('confirmed');
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(5);
    await expect(page.getByTestId('whatif-badge').first()).toHaveText('What-if · Posted today');
    await expect(page.locator('#whatif-card-w1')).toBeFocused();
    // remove one, then start over
    await page.getByTestId('whatif-remove').nth(1).click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(4);
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('whatif-start-over').click();
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
    await expect(page.getByTestId('whatif-baseline')).toBeVisible();
  });

  test('an invalid draft is not added and nothing is partly applied', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('0'); });
    await expect(page.getByTestId('whatif-form')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Enter an amount greater than zero.');
    await page.getByTestId('whatif-amount').fill('25');
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    // a move to the same date is rejected; the existing change and its result stay as they were
    const before = await row(page, 'sts').getByTestId('after').textContent();
    await addChange(page, 'move', async (p) => {
      const sel = p.getByTestId('whatif-occurrence');
      const opt = await sel.locator('option').first().textContent();
      expect(opt).toBeTruthy();
    });
    await expect(page.getByTestId('whatif-form')).toBeVisible(); // no new date: rejected
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(row(page, 'sts').getByTestId('after')).toHaveText(before!);
  });

  test('Can I afford this? carries the purchase into What-if without recording it (D1)', async ({ page }) => {
    await sample(page);
    await page.getByRole('button', { name: 'Can I afford this?' }).click();
    await page.getByTestId('afford-amount').fill('80');
    await page.getByRole('dialog').getByLabel('What is it? (optional)').fill('Headphones');
    await page.getByTestId('afford-whatif').click();
    await expect(page.getByTestId('whatif-banner')).toBeVisible();
    await expect(page.getByTestId('whatif-card-title')).toHaveText('Purchase: Headphones');
    await expect(row(page, 'sts').getByTestId('delta')).toHaveText('−$80.00');
    await leaveAnyway(page, /Discard/i, () => go(page, '/transactions'));
    await expect(page.locator('body')).not.toContainText('Headphones');
  });

  test('stale results are removed when the real data changes; the scenario recalculates from the real data', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('40'); });
    await expect(row(page, 'sts').getByTestId('before')).toHaveText('$2,421.42');
    // a real transaction recorded meanwhile (same tab, Add shortcut): baseline and result follow the real data
    await openFullForm(page);
    await page.getByTestId('amount').fill('10');
    await page.getByTestId('merchant').fill('Coffee');
    await page.getByTestId('save-tx').click();
    await expect(row(page, 'sts').getByTestId('before')).toHaveText('$2,411.42');
    await expect(row(page, 'sts').getByTestId('after')).toHaveText('$2,371.42');
  });

  test('midnight: a change dated yesterday makes the scenario invalid; no stale result is shown', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('15'); });
    await expect(page.getByTestId('whatif-result')).toBeVisible();
    // hold the recalculation (it starts on the next animation frame) to see the screen before it runs
    await page.evaluate(() => { const w = window as unknown as { __held: FrameRequestCallback[]; __raf: typeof requestAnimationFrame }; w.__held = []; w.__raf = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => { w.__held.push(cb); return 0; }; });
    await page.clock.setFixedTime(new Date('2026-11-14T00:01:00'));
    await page.evaluate(() => dispatchEvent(new Event('focus'))); // the app re-reads the date on focus (and every 30 s)
    // before any recalculation: the old result is gone at once and "Calculating…" is showing
    await expect(page.getByTestId('whatif-busy')).toBeVisible();
    await expect(page.getByTestId('whatif-result')).toHaveCount(0);
    await expect(page.getByTestId('whatif-summary')).toHaveCount(0);
    await page.evaluate(() => { const w = window as unknown as { __held: FrameRequestCallback[]; __raf: typeof requestAnimationFrame }; window.requestAnimationFrame = w.__raf; for (const cb of w.__held.splice(0)) w.__raf(cb); });
    await expect(page.getByTestId('whatif-invalid')).toBeVisible();
    await expect(page.getByTestId('whatif-result')).toHaveCount(0);
    await expect(page.getByTestId('whatif-card-error')).toHaveText('Choose today or a later date.');
  });

  test('discard asks first; closing returns to an unchanged Planning', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('5'); });
    page.once('dialog', (d) => void d.dismiss());
    await page.getByTestId('whatif-close').click();
    await expect(page.getByTestId('whatif-banner')).toBeVisible();
    page.once('dialog', (d) => void d.accept());
    await page.getByTestId('whatif-close').click();
    await expect(page.getByRole('heading', { name: 'Planning' })).toBeVisible();
    await page.getByTestId('whatif-entry').click();
    await expect(page.getByTestId('whatif-empty')).toBeVisible(); // nothing kept
  });

  test('keyboard only: add a change, then edit and remove it', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await page.getByTestId('whatif-add').focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('whatif-kind-purchase').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('whatif-amount')).toBeFocused();
    await page.keyboard.type('30');
    await page.getByTestId('whatif-save').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#whatif-card-w1')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('whatif-edit')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
  });

  for (const [width, scheme] of [[320, 'light'], [320, 'dark'], [1440, 'dark']] as const) {
    test(`layout ${width}px ${scheme}: no sideways scroll, banner and labels visible`, async ({ page }) => {
      await sample(page, { width, scheme });
      await openWhatIf(page);
      await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('100'); await p.getByTestId('whatif-label').fill('A rather long what-if purchase description'); });
      await expect(page.getByTestId('whatif-summary')).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await expect(page.getByTestId('whatif-banner')).toBeInViewport();
      await page.screenshot({ path: `test-results/whatif-${width}-${scheme}.png`, fullPage: true });
    });
  }
});

test.describe('5B.2 review corrections', () => {
  const hold = (page: Page) => page.evaluate(() => { const w = window as unknown as { __held: FrameRequestCallback[]; __raf: typeof requestAnimationFrame }; w.__held = []; w.__raf = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => { w.__held.push(cb); return 0; }; });
  const release = (page: Page) => page.evaluate(() => { const w = window as unknown as { __held: FrameRequestCallback[]; __raf: typeof requestAnimationFrame }; window.requestAnimationFrame = w.__raf; for (const cb of w.__held.splice(0)) w.__raf(cb); });
  const buy = (page: Page, amount: string, date?: string) => addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill(amount); if (date) await p.getByTestId('whatif-date').fill(date); });

  test('F1: the Lowest point row (after month-end) opens each version\'s Safe to Spend explanation with that low', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await buy(page, '100');
    const checking = demo().settings.defaultAccountId!;
    const r = expected([{ id: 'w1', kind: 'purchase', accountId: checking, date: TODAY, amountCents: 10000, label: whatIfRecordLabel('', 'purchase'), status: 'confirmed' }]);
    const low = r.diff.safeToSpend.lowPoint;
    expect(low.before.date > '2026-11-30').toBe(true); // the low is after month-end (Dec 1)
    await expect(row(page, 'low').locator('th')).toContainText('Lowest point through Dec 31');
    await expect(row(page, 'low').getByTestId('before')).toHaveText(`${fmt(low.before.cents)} Dec 1`);
    await row(page, 'low').getByTestId('whatif-why-now-low').click();
    const dlg = page.getByRole('dialog');
    await expect(page.getByRole('dialog', { name: 'Why this number? · Safe to Spend' })).toBeVisible();
    await expect(dlg).toContainText('Lowest point: Dec 1');
    await expect(dlg).toContainText(fmt(low.before.cents));
    await expect(dlg).not.toContainText('Lowest balance this month');
    await page.keyboard.press('Escape');
    await row(page, 'low').getByTestId('whatif-why-low').click();
    await expect(page.getByRole('dialog', { name: 'Why this number? · What-if: Safe to Spend' })).toBeVisible();
    await expect(dlg).toContainText(fmt(low.after.cents));
  });

  test('F2: a card purchase posted today: start of today and every day read as owed, positive, under visible "Owed" headings', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    const visa = demo().accounts.find((a) => a.type === 'credit_card')!;
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('100'); await p.getByRole('dialog').getByLabel('Pay with').selectOption(visa.id); });
    await expect(page.getByTestId('whatif-today-start')).toHaveCount(0); // F3: all cash isn't touched by a card purchase
    await page.getByTestId('whatif-scope').selectOption(visa.id);
    await expect(page.getByTestId('whatif-today-start')).toContainText('Start of today (owed): $253.41 → $353.41');
    await expect(page.getByTestId('whatif-today-start')).toContainText('Includes 1 what-if change recorded today');
    await expect(page.getByTestId('whatif-days').locator('thead')).toContainText('Owed now');
    await expect(page.getByTestId('whatif-days').locator('thead')).toContainText('Owed with these changes');
    const first = page.getByTestId('whatif-day').first();
    await expect(first.getByTestId('before')).toHaveText('$253.41');
    await expect(first.getByTestId('after')).toHaveText('$353.41');
    // F3: Savings isn't touched either
    await page.getByTestId('whatif-scope').selectOption(demo().accounts.find((a) => a.type === 'savings')!.id);
    await expect(page.getByTestId('whatif-today-start')).toHaveCount(0);
  });

  test('F4: two removals before the first is calculated both apply; a date change during a pending removal never restores it', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    for (const a of ['11', '12', '13']) await buy(page, a, '2026-11-20');
    await expect(page.getByTestId('whatif-card')).toHaveCount(3);
    await hold(page);
    await page.getByTestId('whatif-remove').first().click();
    await page.getByTestId('whatif-remove').first().click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(page.getByTestId('whatif-result')).toHaveCount(0); // never the old result meanwhile
    await release(page);
    await expect(page.getByTestId('whatif-result')).toBeVisible();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(page.getByTestId('whatif-card')).toContainText('$13.00');
    await buy(page, '14', '2026-11-21');
    await expect(page.getByTestId('whatif-card')).toHaveCount(2);
    await hold(page);
    await page.getByTestId('whatif-remove').first().click();
    await page.clock.setFixedTime(new Date('2026-11-14T00:01:00')); // the real date changes before that removal is calculated
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await release(page);
    await expect(page.getByTestId('whatif-result')).toBeVisible();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(page.getByTestId('whatif-card')).toContainText('$14.00');
  });

  test('F5: choosing as From the account that was To moves To; the shown accounts are the ones used', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await page.getByTestId('whatif-add').click();
    await page.getByTestId('whatif-kind-transfer').click();
    const dlg = page.getByRole('dialog');
    await page.getByTestId('whatif-amount').fill('40');
    const to = await dlg.getByLabel('To', { exact: true }).inputValue();
    await dlg.getByLabel('From', { exact: true }).selectOption(to);
    const newTo = await dlg.getByLabel('To', { exact: true }).inputValue();
    expect(newTo).not.toBe(to);
    expect(await dlg.getByLabel('To', { exact: true }).locator('option:checked').getAttribute('value')).toBe(newTo);
    const name = (id: string) => demo().accounts.find((a) => a.id === id)!.name;
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toContainText(`${name(to)} → ${name(newTo)}`);
  });

  test('F6: after Remove (keyboard), focus moves to the next change\'s Edit, then to Add a change', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await buy(page, '5');
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await buy(page, '6');
    await expect(page.getByTestId('whatif-card')).toHaveCount(2);
    await expect(page.getByTestId('whatif-result')).toBeVisible();
    await page.getByTestId('whatif-remove').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(page.locator('#whatif-edit-w2')).toBeFocused();
    await page.keyboard.press('Tab'); // to its Remove
    await expect(page.getByTestId('whatif-remove')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
    await expect(page.getByTestId('whatif-add')).toBeFocused();
  });

  test('F7: the real Add transaction opened on What-if (N or the Add button) says it records a real transaction', async ({ page }) => {
    await sample(page);
    await openWhatIf(page);
    await openFullForm(page);
    await expect(page.getByTestId('add-real-note')).toHaveText("This records a real transaction. It isn't part of the what-if.");
    await page.keyboard.press('Escape');
    await page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'Add Transaction' }).click();
    await expect(page.getByTestId('add-real-note')).toBeVisible();
    await page.keyboard.press('Escape');
    await go(page, '/planning');
    await page.getByRole('heading', { name: 'Planning', exact: true }).click();
    await openFullForm(page);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByTestId('add-real-note')).toHaveCount(0); // only on the What-if screen
  });
});

test.describe('5B.2 What-if never touches saved data', () => {
  test('a real workspace: encrypted records and revision are byte-identical after a what-if session; no browser storage used', async ({ page }) => {
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    const dump = () => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('clarity'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const all = async (store: string) => new Promise<unknown[]>((res) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result); });
      const out = JSON.stringify([await all('rows'), await all('meta')]);
      db.close();
      return { out, ls: JSON.stringify(Object.keys(localStorage).sort()), ss: JSON.stringify(Object.keys(sessionStorage).sort()), dbs: (await indexedDB.databases()).map((d) => d.name).sort().join(',') };
    });
    const before = await dump();
    await openWhatIf(page);
    await addChange(page, 'purchase', async (p) => { await p.getByTestId('whatif-amount').fill('100'); await p.getByTestId('whatif-label').fill('Bike'); });
    await addChange(page, 'skip', async () => {});
    await addChange(page, 'income', async (p) => { await p.getByTestId('whatif-amount').fill('60'); await p.getByTestId('whatif-date').fill('2026-09-10'); });
    await expect(page.getByTestId('whatif-card')).toHaveCount(3);
    await expect(page.locator('body')).not.toContainText('sim_');
    expect(await dump()).toEqual(before);
    // locking discards the what-if; unlocking shows an empty one
    await page.getByRole('button', { name: 'Lock' }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill('river otter lantern');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await go(page, '/what-if');
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
    // (locking itself opens the separate device-trust database, "clarity-device", before any what-if: compared above)
    const after = await dump();
    expect([after.out, after.ls, after.ss]).toEqual([before.out, before.ls, before.ss]);
  });
});
