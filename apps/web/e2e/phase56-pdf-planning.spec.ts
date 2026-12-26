import { expect, test, type Page } from './test';
import { startOver, uncovered } from './helpers';

/** Phase 56: a budget PDF beside what Planning already has. Every PDF here is made up. */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
async function review(page: Page, rows: string[][], es = false) {
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: es ? 'Explorar datos de ejemplo' : 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/budget');
  await page.getByTestId('budget-pdf').click();
  const p = await page.context().newPage();
  await p.setContent(`<table style="font:12px Arial" cellpadding=5>${rows.map((r) => `<tr>${r.map((c, i) => `<td style="${i ? 'text-align:right;width:90px' : 'width:200px'}">${c}</td>`).join('')}</tr>`).join('')}</table>`);
  const buffer = await p.pdf({ format: 'Letter' });
  await p.close();
  await page.getByTestId('pdf-file').setInputFiles({ name: 'mine.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.getByTestId('pdf-planning')).toBeVisible();
}
const ROWS = [['Bill', 'Due', 'Budget'], ['INCOME', '', ''], ['Paycheck 1', '', '1,860'], ['Paycheck 2', '', '1,860'], ['Freelance', '', '300'], ['EXPENSES', '', ''], ['Rent', '1st', '1,500'], ['Water', '5th', '45'], ['Phone', '22nd', '65'], ['Food', '', '450'], ['Savings', '', '250']];
const row = (page: Page, state: string, name: string) => page.getByTestId(`pp-${state}`).filter({ has: page.getByText(name, { exact: true }) });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const width of [390, 440, 1280]) test(`what the PDF and Planning say at ${width}: changed and added only when chosen, with one undo`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await review(page, ROWS);
  await expect(row(page, 'same', 'Paycheck 1 + Paycheck 2')).toContainText('2 payments make the PDF’s month');
  await expect(row(page, 'same', 'Phone')).toBeVisible();
  await expect(row(page, 'same', 'Savings')).toBeVisible();
  await expect(row(page, 'missing', 'Freelance')).toBeVisible();
  await expect(row(page, 'different', 'Rent')).toContainText('Planning has $1,450.00, monthly on the 1st');
  await expect(page.getByTestId('pdf-planning').getByText('Food')).toHaveCount(0);
  await expect(page.getByTestId('pp-plan')).toHaveCount(0); // nothing is chosen for them
  await expect(page.getByTestId('pdf-save-btn')).toHaveText(/^Save \d budgets$/);

  // a different amount: Planning takes the PDF's only when ticked, and a cleared amount can't be saved
  await row(page, 'different', 'Rent').getByLabel('Change it in Planning').check();
  await expect(page.getByLabel('New amount for Rent, each payment')).toHaveValue('1500.00');
  await page.getByLabel('New amount for Rent, each payment').fill('');
  await expect(page.getByTestId('pdf-save-btn')).toBeDisabled();
  await page.getByLabel('New amount for Rent, each payment').fill('1500');

  // a new bill: filled in from the PDF, with its day, and handed back to the page
  const water = row(page, 'missing', 'Water');
  await water.getByRole('button', { name: 'Add Water to Planning' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByTestId('draft-intro')).toContainText('The date comes from the PDF: day 5');
  await expect(form.getByLabel('Next date')).toHaveValue(/-05$/);
  await form.getByTestId('recurring-save').click();
  await expect(water).toContainText('Will be added: Monthly on the 5th');
  // without a day in the PDF the date is left for the person
  await page.getByRole('button', { name: 'Add Freelance to Planning' }).click();
  await expect(form.getByLabel('Next date')).toHaveValue('');
  await form.getByTestId('recurring-save').click();
  await expect(form).toContainText('Choose a date.');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(row(page, 'missing', 'Freelance')).not.toContainText('Will be added');
  await uncovered(page);

  await expect(page.getByTestId('pp-plan')).toContainText('Replaces $1,450.00');
  await expect(page.getByTestId('pdf-save-btn')).toHaveText(/^Save \d budgets and 2 Planning changes$/);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('pdf-save-btn').click();
  await expect(page).toHaveURL(/\/budget$/);
  await go(page, '/planning');
  const main = page.getByRole('main');
  const bills = page.locator('[aria-controls="gl-bills"]'); // folded on phones
  if (width < 1000 && (await bills.getAttribute('aria-expanded')) === 'false') await bills.click();
  await expect(main).toContainText('Water');
  await expect(main).toContainText('$1,500.00');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main).not.toContainText('Water');
  await expect(main).not.toContainText('$1,500.00');
  expect(errors).toEqual([]);
});

test('the person can say what a line is, and the comparison follows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await review(page, [['Bill', 'Budget'], ['BILLS', ''], ['Oakwood apartments', '1,450'], ['Paycheck', '4,200']]);
  await page.getByLabel('Oakwood apartments in Planning').selectOption({ label: 'Rent' });
  await expect(row(page, 'same', 'Oakwood apartments')).toBeVisible();
  await expect(page.getByLabel('Oakwood apartments in Planning')).toHaveValue(/./); // and can take it back
  // a month's pay is never split by guessing
  await row(page, 'different', 'Paycheck').getByLabel('Change it in Planning').check();
  await expect(page.getByLabel('New amount for Paycheck, each payment')).toHaveValue('');
  await expect(row(page, 'different', 'Paycheck')).toContainText('Enter the amount of each payment');
  await page.getByLabel('Paycheck in Planning').selectOption({ label: 'Not there' });
  await expect(row(page, 'missing', 'Paycheck')).toBeVisible();
});

test.describe('in Spanish', () => {
  test.use({ locale: 'es-MX', viewport: { width: 320, height: 700 }, colorScheme: 'dark' });
  test('all of it is in Spanish and fits 320', async ({ page }) => {
    await review(page, [['Concepto', 'Presupuesto'], ['Sueldo', '3.720,00'], ['Renta', '1.500,00'], ['Agua', '45,00'], ['Teléfono', '65,00']], true);
    await expect(row(page, 'different', 'Renta')).toBeVisible();
    await row(page, 'different', 'Renta').getByLabel('Cambiarlo en Planificación').check();
    await expect(page.getByTestId('pdf-save-btn')).toContainText('1 cambio en Planificación');
    expect(await wide(page)).toBeLessThanOrEqual(0);
    expect(await page.getByTestId('pdf-planning').innerText()).not.toMatch(/\b(Planning|Change|Add|Not|the|month|every|payments)\b/i);
  });
});
