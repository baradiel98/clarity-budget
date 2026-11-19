import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 7B with a saved workspace (the test-mode build: a real encrypted IndexedDB vault with sample data, port 4174):
 * Ask history lives only in memory: a reload or lock → unlock starts empty, and nothing about the questions is stored.
 */
const PASSPHRASE = 'clarity sample data';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function open(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.goto('/');
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
async function askQ(page: Page, q: string) {
  const before = await page.getByTestId('ask-entry').count();
  await page.getByTestId('ask-input').fill(q);
  await page.getByTestId('ask-input').press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(before + 1);
}

test('history is cleared by a reload and by lock → unlock; questions are never stored', async ({ page }) => {
  await open(page);
  await page.getByTestId('home-ask').click();
  await askQ(page, 'What is my Safe to Spend?');
  await askQ(page, 'How much did I spend at Whole Foods last month?');
  // reload: the same encrypted workspace opens again, without the answers
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/ask');
  await expect(page.getByTestId('ask-input')).toBeVisible();
  await expect(page.getByTestId('ask-entry')).toHaveCount(0);
  // lock → unlock
  await askQ(page, 'What bills are due this week?');
  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
  await expect(page.getByText('What bills are due this week?')).toHaveCount(0);
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/ask');
  await expect(page.getByTestId('ask-input')).toBeVisible();
  await expect(page.getByTestId('ask-entry')).toHaveCount(0);
  // nothing about the questions in browser storage (the vault rows are encrypted; local/session storage hold no text)
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/Whole Foods|Safe to Spend|bills are due/);
});

test('Phase 7D: lock → unlock leaves no handoff behind (Capture text and Can I afford? start empty)', async ({ page }) => {
  await open(page);
  await page.getByTestId('home-ask').click();
  await askQ(page, 'I spent $45 at Walmart yesterday');
  await page.getByTestId('ask-handoff-capture').click();
  await expect(page.getByTestId('capture-text')).toHaveValue('I spent $45 at Walmart yesterday');
  await page.getByRole('button', { name: 'Lock' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await go(page, '/capture');
  await expect(page.getByTestId('capture-text')).toHaveValue('');
  await go(page, '/');
  await page.getByRole('button', { name: 'Can I afford this?' }).click();
  await expect(page.getByTestId('afford-amount')).toHaveValue('');
  await expect(page.getByTestId('afford-handoff-note')).toHaveCount(0);
  expect(page.url()).not.toMatch(/Walmart|45/);
});
