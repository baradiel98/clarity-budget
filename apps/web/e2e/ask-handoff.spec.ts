import { expect, test, type Page } from '@playwright/test';
import { leaveAnyway, openFullForm, startOver } from './helpers';

/**
 * Phase 7D on the web (production build, sample data, Fri Nov 13, 2026, Chromium): Ask hands its resolved details to
 * Capture, What-if and Can I afford?, which open filled in for review. Nothing is saved, added or calculated by the
 * handoff; it never travels in the URL or browser storage.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await go(page, '/ask');
}
async function askQ(page: Page, q: string) {
  const before = await page.getByTestId('ask-entry').count();
  await page.getByTestId('ask-input').fill(q);
  await page.getByTestId('ask-input').press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(before + 1);
  return page.getByTestId('ask-entry').first();
}
const storage = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));

test('Capture: the sentence arrives unchanged; nothing is read or saved; the URL carries nothing', async ({ page }) => {
  await sample(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const before = await storage(page);
  const q = 'I spent $45 at Walmart yesterday';
  const e = await askQ(page, q);
  await expect(e.getByTestId('ask-handoff-capture')).toHaveText('Open Capture');
  await expect(e.getByTestId('ask-handoff')).toContainText('Opens with this information filled in for you to review. Nothing is saved automatically.');
  await e.getByTestId('ask-handoff-capture').click();
  await expect(page).toHaveURL(/\/capture$/);
  await expect(page.getByTestId('capture-text')).toHaveValue(q);
  await expect(page.getByText('Discard all')).toHaveCount(0); // not read: no drafts
  expect(await storage(page)).toBe(before);
  expect(requests).toEqual([]);
  await go(page, '/transactions');
  await page.getByLabel('Search transactions').fill('walmart');
  await expect(page.getByText('Try a different period or clear the search.')).toBeVisible();
});

const WHATIF: [string, string, (page: Page) => Promise<void>][] = [
  ['What if I spend $300 today from Everyday Checking?', 'Add: Purchase', async (page) => {
    await expect(page.getByTestId('whatif-amount')).toHaveValue('300.00');
    await expect(page.getByTestId('whatif-date')).toHaveValue('2026-11-13');
    await expect(page.getByLabel('Pay with').locator('option:checked')).toHaveText(/Everyday Checking/);
    await expect(page.getByTestId('whatif-label')).toHaveValue('');
  }],
  ['What if I get $500 on Dec 5 into Everyday Checking?', 'Add: Income', async (page) => {
    await expect(page.getByTestId('whatif-amount')).toHaveValue('500.00');
    await expect(page.getByTestId('whatif-date')).toHaveValue('2026-12-05');
    await expect(page.getByLabel('Into').locator('option:checked')).toHaveText(/Everyday Checking/);
  }],
  ['What if I skip Rent?', 'Add: Skip a scheduled item', async (page) => {
    await expect(page.getByTestId('whatif-occurrence').locator('option:checked')).toHaveText(/^Rent · Dec 1/);
  }],
  ['What if I move Rent to Dec 4?', 'Add: Move a scheduled item', async (page) => {
    await expect(page.getByTestId('whatif-occurrence').locator('option:checked')).toHaveText(/^Rent · Dec 1/);
    await expect(page.getByTestId('whatif-newdate')).toHaveValue('2026-12-04');
  }],
  ['What if Electricity is $150?', 'Add: Change a scheduled amount', async (page) => {
    await expect(page.getByTestId('whatif-occurrence').locator('option:checked')).toHaveText(/^Electricity/);
    await expect(page.getByTestId('whatif-amount')).toHaveValue('150.00');
  }],
];
for (const [q, title, check] of WHATIF) {
  test(`What-if handoff: ${q} → the ${title.slice(5)} form, filled in; nothing added or calculated until Add change`, async ({ page }) => {
    await sample(page);
    const e = await askQ(page, q);
    await e.getByTestId('ask-handoff-what_if').click();
    await expect(page).toHaveURL(/\/what-if$/);
    const form = page.getByRole('dialog');
    await expect(form.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByTestId('whatif-handoff-note')).toContainText('Nothing has been saved. Press Add change to try it.');
    await expect(page.getByTestId('whatif-save')).toHaveText('Add change');
    await check(page);
    await expect(page.getByTestId('whatif-card')).toHaveCount(0); // not added
    await expect(page.getByTestId('whatif-results').getByRole('heading', { name: 'Your forecast now' })).toBeVisible(); // nothing calculated for it
    await page.getByTestId('whatif-save').click();
    await expect(page.getByTestId('whatif-card')).toHaveCount(1);
    await expect(page.getByTestId('whatif-badge')).toContainText('What-if');
    await leaveAnyway(page, /Discard/i, () => go(page, '/')); // Phase 12B: the change isn't saved
    await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42'); // real figures unchanged
  });
}

test('What-if: Cancel adds nothing; opening What-if again starts empty (the handoff was used once)', async ({ page }) => {
  await sample(page);
  await (await askQ(page, 'What if I skip Rent?')).getByTestId('ask-handoff-what_if').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('whatif-empty')).toBeVisible();
  await go(page, '/ask');
  await go(page, '/what-if');
  await expect(page.getByTestId('whatif-results')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Can I afford?: resolved values filled in, the verdict is the screen’s own (same as typing them); Can I afford → What-if unchanged', async ({ page }) => {
  await sample(page);
  const e = await askQ(page, 'Can I afford $300 on Nov 20 from Everyday Checking?');
  await e.getByTestId('ask-handoff-afford').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByTestId('afford-handoff-note')).toHaveText('Filled in from Ask Clarity for you to review. Nothing has been saved.');
  await expect(dlg.getByTestId('afford-amount')).toHaveValue('300.00');
  await expect(dlg.getByLabel('Pay with').locator('option:checked')).toHaveText(/Everyday Checking/);
  await expect(dlg.getByLabel('When')).toHaveValue('2026-11-20');
  const handed = await dlg.getByTestId('afford-headline').textContent();
  await dlg.getByRole('button', { name: 'Close', exact: true }).first().click();
  // the same values typed by hand give the same verdict
  await go(page, '/');
  await page.getByRole('button', { name: 'Can I afford this?' }).click();
  await expect(dlg.getByTestId('afford-handoff-note')).toHaveCount(0);
  await expect(dlg.getByTestId('afford-amount')).toHaveValue(''); // the handoff was used once
  await dlg.getByTestId('afford-amount').fill('300');
  await dlg.getByLabel('Pay with').selectOption({ label: 'Everyday Checking' });
  await dlg.getByLabel('When').fill('2026-11-20');
  await expect(dlg.getByTestId('afford-headline')).toHaveText(handed!);
  // existing D1: carry it into What-if, added and calculated as before
  await dlg.getByTestId('afford-whatif').click();
  await expect(page).toHaveURL(/\/what-if$/);
  await expect(page.getByTestId('whatif-card')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('an answer that is out of date offers no handoff (Ask again instead)', async ({ page }) => {
  await sample(page);
  await askQ(page, 'What if I skip Rent?');
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await openFullForm(page);
  await page.getByTestId('amount').fill('25');
  await page.getByTestId('merchant').fill('Bakery');
  await page.getByTestId('save-tx').click();
  const old = page.getByTestId('ask-entry').first();
  await expect(old).toHaveAttribute('data-stale', 'true');
  await expect(old.getByTestId('ask-handoff')).toHaveCount(0);
  await old.getByTestId('ask-again').click();
  await expect(page.getByTestId('ask-entry').first().getByTestId('ask-handoff-what_if')).toBeVisible();
});
