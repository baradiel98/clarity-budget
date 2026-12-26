import { expect, test, type Locator, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard, openFullForm, startOver } from './helpers';

/**
 * Visual V4: the What-if screen's layout. Hypothetical things carry one quiet marker (an accent rule on change cards and
 * the banner, a tint on the "With these changes" column) and always the words "What-if"; results come first, then
 * warnings, then the days that change. Production build, sample data, today Fri, Nov 13, 2026.
 *
 * Hand-worked "heavy" scenario (a $4,000.00 purchase posted today, the Nov 19 paycheck skipped, Rent changed to $1,900.00):
 *   start of today $2,871.23 − $4,000.00 = −$1,128.77; month-end (Nov 30) $4,071.42 − $4,000.00 − $1,860.00 = −$1,788.58
 *   (Rent is Dec 1, after month-end).
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await go(page, '/planning');
  await page.getByTestId('whatif-entry').click();
  await expect(page.getByTestId('whatif-baseline')).toBeVisible();
}
async function add(page: Page, kind: string, fill: () => Promise<void>) {
  await page.getByTestId('whatif-add').click();
  await page.getByTestId(`whatif-kind-${kind}`).click();
  await fill();
  await page.getByTestId('whatif-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(900); // a press sooner is still the one on Save (lib/clickThrough.ts)
}
const occ = async (page: Page, text: string) => {
  const sel = page.getByTestId('whatif-occurrence');
  await sel.selectOption((await sel.locator('option', { hasText: text }).first().getAttribute('value'))!);
};
async function heavy(page: Page) {
  await add(page, 'purchase', async () => { await page.getByTestId('whatif-amount').fill('4000'); await page.getByTestId('whatif-label').fill('Car repair'); });
  await add(page, 'skip', async () => { await occ(page, 'Paycheck'); });
  await add(page, 'setAmount', async () => { await occ(page, 'Rent'); await page.getByTestId('whatif-amount').fill('1900'); });
  await expect(page.getByTestId('whatif-result')).toBeVisible();
}
async function multi(page: Page) {
  await add(page, 'purchase', async () => { await page.getByTestId('whatif-amount').fill('100'); await page.getByTestId('whatif-label').fill('Shoes'); });
  await add(page, 'income', async () => { await page.getByTestId('whatif-amount').fill('500'); await page.getByTestId('whatif-date').fill('2026-11-20'); await page.getByTestId('whatif-label').fill('Freelance invoice for the October website project and the follow-up fixes'); });
  await add(page, 'skip', async () => { await occ(page, 'Phone'); });
  await expect(page.getByTestId('whatif-card')).toHaveCount(3);
  await expect(page.getByTestId('whatif-result')).toBeVisible();
}
const box = async (l: Locator) => (await l.boundingBox())!;
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
const noSideways = async (page: Page, w: number) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);

test('one quiet what-if marker, no dashed outlines; Add a change sits on the Changes card; the banner text is unchanged', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('whatif-banner')).toHaveText('What-if: nothing here is saved. Your real transactions and plan are unchanged.');
  const changes = page.getByTestId('whatif-changes');
  await expect(changes.getByTestId('whatif-add')).toBeVisible();
  await expect(page.getByTestId('whatif-add')).toHaveCount(1);
  await multi(page);
  const dashed = await page.getByTestId('whatif').evaluate((root) => [...root.querySelectorAll('*')].filter((el) => { const s = getComputedStyle(el); return [s.borderTopStyle, s.borderLeftStyle, s.borderRightStyle, s.borderBottomStyle].includes('dashed'); }).length);
  expect(dashed).toBe(0);
  // each change card: the accent rule and the words
  const card = page.getByTestId('whatif-card').first();
  const rule = await card.evaluate((el) => { const s = getComputedStyle(el); return { w: parseFloat(s.borderLeftWidth), c: s.borderLeftColor }; });
  expect(rule.w).toBe(3);
  await expect(card.getByTestId('whatif-badge')).toHaveText('What-if · Posted today');
  await expect(card).toHaveAttribute('aria-label', 'What-if change: Purchase: Shoes, $100.00 · Everyday Checking · Nov 13');
  // the with-changes column is tinted; "Now" isn't
  const bg = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  const sts = page.getByTestId('whatif-row-sts');
  expect(await bg(sts.getByTestId('after'))).not.toBe(await bg(sts.getByTestId('before')));
  await expect(page.locator('table.whatif-summary thead th').nth(2)).toContainText('What-if');
});

test('heavy scenario: results, then warnings, then days; negative figures in red; figures as worked by hand', async ({ page }) => {
  await sample(page);
  await heavy(page);
  const order = await page.getByTestId('whatif-result').evaluate((el) => {
    const y = (id: string) => el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top;
    return [y('whatif-summary'), y('whatif-warnings'), y('whatif-days')];
  });
  expect(order[0]).toBeLessThan(order[1]!);
  expect(order[1]).toBeLessThan(order[2]!);
  await expect(page.getByTestId('whatif-warnings')).toContainText('Cash projected below zero');
  await expect(page.getByTestId('whatif-today-start')).toContainText('$2,871.23');
  await expect(page.getByTestId('whatif-today-start')).toContainText('−$1,128.77');
  const me = page.getByTestId('whatif-row-monthEnd');
  await expect(me.getByTestId('before')).toHaveText('$4,071.42');
  await expect(me.getByTestId('after')).toHaveText('−$1,788.58');
  await expect(me.getByTestId('after').locator('.money')).toHaveClass(/neg/);
  await expect(me.getByTestId('before').locator('.money')).not.toHaveClass(/neg/);
  await expect(page.getByTestId('whatif-day').first().getByTestId('after').locator('.money')).toHaveClass(/neg/);
});

for (const w of [320, 390]) {
  test(`${w}px: every scenario fits without sideways scrolling; figures, links and actions don't overlap; touch sizes`, async ({ page }) => {
    await sample(page, w);
    await noSideways(page, w); // empty
    await expect(page.getByTestId('whatif-empty')).toBeVisible();
    await add(page, 'purchase', async () => { await page.getByTestId('whatif-amount').fill('100'); });
    await noSideways(page, w); // single
    await page.getByTestId('whatif-start-over').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(0);
    await multi(page);
    await noSideways(page, w);
    page.on('dialog', (d) => void d.accept());
    await page.getByTestId('whatif-start-over').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(0);
    await heavy(page);
    await page.getByTestId('whatif-days-toggle').click(); // long list
    expect(await page.getByTestId('whatif-day').count()).toBeGreaterThan(40);
    await noSideways(page, w);
    // Edit and Remove are full touch targets and don't overlap the card's text
    for (const c of await page.getByTestId('whatif-card').all()) {
      const [e, r, t] = [await box(c.getByTestId('whatif-edit')), await box(c.getByTestId('whatif-remove')), await box(c.getByTestId('whatif-card-title'))];
      expect(e.height).toBeGreaterThanOrEqual(40);
      expect(r.height).toBeGreaterThanOrEqual(40);
      expect(overlaps(e, t) || overlaps(r, t) || overlaps(e, r)).toBe(false);
    }
    // a summary row: Now and With these changes side by side, Change on its own line under them (narrow phones); none overlapping
    for (const key of ['sts', 'monthEnd', 'low']) {
      const row = page.getByTestId(`whatif-row-${key}`);
      const [b, a, d] = [await box(row.getByTestId('before')), await box(row.getByTestId('after')), await box(row.getByTestId('delta'))];
      expect(overlaps(b, a) || overlaps(a, d) || overlaps(b, d)).toBe(false);
      expect(Math.abs(b.y - a.y)).toBeLessThan(8);
      expect(d.y).toBeGreaterThanOrEqual(Math.max(b.y + b.height, a.y + a.height) - 1);
    }
    // nothing in the results is cut off or broken mid-word: every cell's content fits its cell
    const clipped = await page.getByTestId('whatif-result').evaluate((root) => [...root.querySelectorAll('tbody td, tbody th')].flatMap((cell) => {
      const c = cell.getBoundingClientRect();
      return [...cell.querySelectorAll('.money, .btn-link')].filter((el) => { const r = el.getBoundingClientRect(); return r.right > c.right + 1 || r.left < c.left - 1; }).map((el) => el.textContent);
    }));
    expect(clipped).toEqual([]); // every figure and link stays inside its own cell
    for (const t of await page.getByTestId('whatif-result').getByText('Changed', { exact: true }).all()) expect((await box(t)).height).toBeLessThan(24);
    // a day: the date and its two Day details links on one line, the balances under them
    const day = page.getByTestId('whatif-day').first();
    const [date, link, before] = [await box(day.locator('th')), await box(day.getByTestId('whatif-day-details')), await box(day.getByTestId('before'))];
    expect(Math.abs((date.y + date.height / 2) - (link.y + link.height / 2))).toBeLessThan(10);
    expect(before.y).toBeGreaterThanOrEqual(date.y + date.height - 1);
    expect(link.height).toBeGreaterThanOrEqual(32);
    // the header actions sit side by side, the same width
    const [so, cl] = [await box(page.getByTestId('whatif-start-over')), await box(page.getByTestId('whatif-close'))];
    expect(Math.abs(so.y - cl.y)).toBeLessThan(1);
    expect(Math.abs(so.width - cl.width)).toBeLessThan(1);
  });
}

test('keyboard and labels: add, edit and start over without a mouse; Day details buttons name their date and version', async ({ page }) => {
  await sample(page);
  page.on('dialog', (d) => void d.accept());
  await page.getByTestId('whatif-close').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('whatif-add')).toBeFocused(); // Close → Add a change
  await page.keyboard.press('Enter');
  await page.getByTestId('whatif-kind-purchase').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('whatif-amount')).toBeFocused();
  await page.keyboard.type('250');
  await page.getByTestId('whatif-save').focus();
  await page.keyboard.press('Enter');
  const card = page.getByTestId('whatif-card');
  await expect(card).toBeFocused(); // focus moves to the new change
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('whatif-edit')).toBeFocused();
  await expect(page.getByTestId('whatif-edit')).toHaveAccessibleName('Edit Purchase');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('whatif-amount')).toHaveValue('250.00');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('whatif-day-details').first()).toHaveAccessibleName('Day details with these changes: Fri, Nov 13');
  await expect(page.getByRole('button', { name: 'Day details now: Fri, Nov 13' })).toBeVisible();
  await expect(page.getByTestId('whatif-live')).toContainText('With these changes, Safe to Spend would be');
  await page.getByTestId('whatif-start-over').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('whatif-card')).toHaveCount(0);
  await expect(page.getByTestId('whatif-add')).toBeFocused();
});

test('a real workspace: after adding, editing, removing and resetting what-if changes, records, undo history and the backup are unchanged', async ({ page }) => {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  // one real purchase first: it must still be the action Undo reverses afterwards
  await openFullForm(page);
  await page.getByTestId('amount').fill('7.25');
  await page.getByTestId('merchant').fill('Real coffee');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const dump = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('clarity'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const all = async (store: string) => new Promise<unknown[]>((res) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result); });
    const rows = await all('rows');
    const out = { rows: JSON.stringify(rows), meta: JSON.stringify(await all('meta')) };
    db.close();
    return { ...out, ls: JSON.stringify(Object.keys(localStorage).sort()), ss: JSON.stringify(Object.keys(sessionStorage).sort()) };
  });
  const before = await dump();
  await go(page, '/planning');
  await page.getByTestId('whatif-entry').click();
  page.on('dialog', (d) => void d.accept());
  await add(page, 'purchase', async () => { await page.getByTestId('whatif-amount').fill('100'); await page.getByTestId('whatif-label').fill('Bike'); });
  await add(page, 'income', async () => { await page.getByTestId('whatif-amount').fill('60'); await page.getByTestId('whatif-date').fill('2026-09-10'); });
  await page.getByTestId('whatif-edit').first().click();
  await page.getByTestId('whatif-amount').fill('120');
  await page.getByTestId('whatif-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByTestId('whatif-remove').last().click();
  await expect(page.getByTestId('whatif-card')).toHaveCount(1);
  await add(page, 'skip', async () => {});
  await page.getByTestId('whatif-start-over').click();
  await expect(page.getByTestId('whatif-card')).toHaveCount(0);
  await page.getByTestId('whatif-close').click();
  expect(await dump()).toEqual(before);
  // the backup is made from exactly the stored records
  await go(page, '/settings#backup');
  const dl = page.waitForEvent('download');
  await page.getByTestId('backup-btn').click();
  const file = JSON.parse(await (await (await dl).createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8')));
  const stored = (JSON.parse(before.rows) as { id: string; deleted?: boolean }[]).filter((r) => !r.deleted);
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
  expect(file.rows.length).toBeGreaterThan(0);
  for (const id of ids(stored)) expect(ids(file.rows)).toContain(id);
  expect(JSON.stringify(file.rows).includes('What-if')).toBe(false);
  // Undo still reverses the real purchase: the what-if added nothing to the undo history
  await go(page, '/transactions');
  await expect(page.getByText('Real coffee').first()).toBeVisible();
  await page.getByRole('heading', { name: 'Transactions' }).click();
  await page.keyboard.press('Control+z');
  await expect(page.getByText('Real coffee')).toHaveCount(0);
});
