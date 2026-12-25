import { expect, test, type Page } from '@playwright/test';

/** Phase 43: a budget read from a PDF. Every PDF here is made up. */
const LOCKED = 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPDJkZTgzODJiZGM+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKL0ZvbnQgPDwKL0YgNSAwIFIKPj4KPj4KL01lZGlhQm94IFsgMC4wIDAuMCA0MDAgMzAwIF0KL1BhcmVudCAyIDAgUgovQ29udGVudHMgNiAwIFIKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL1R5cGUgL0ZvbnQKL1N1YnR5cGUgL1R5cGUxCi9CYXNlRm9udCAvSGVsdmV0aWNhCj4+CmVuZG9iago2IDAgb2JqCjw8Ci9MZW5ndGggOTEKPj4Kc3RyZWFtCn1Y6S6F41CpcQBT4ZNac5Lf4ENLvAiRA4R5q5C4NN5+Yusxj5bG4FCi8HcABujJRlNwBjm3CaUXsDY+zAsE6T5jmYx4JUd3Z8wc3maZz78JNFg1q0Yw6mkbmRcKZW5kc3RyZWFtCmVuZG9iago3IDAgb2JqCjw8Ci9WIDIKL1IgMwovTGVuZ3RoIDEyOAovUCA0Mjk0OTY3MjkyCi9GaWx0ZXIgL1N0YW5kYXJkCi9PIDwwZTUyMjkyNWEzZTRlODc0YzNjZmFjYmVmNTExYTczYWM0ZWMyYmQ4NjVkY2QzZDQ2Mjc2MTQ5MTdhYmZkN2U0PgovVSA8ZGZkNjgxOTM1Yzc1NmM1MTNjMzljMWVmMzhlZWM0ZDQyOGJmNGU1ZTRlNzU4YTQxNjQwMDRlNTZmZmZhMDEwOD4KPj4KZW5kb2JqCnhyZWYKMCA4CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMDU5IDAwMDAwIG4gCjAwMDAwMDAxMTggMDAwMDAgbiAKMDAwMDAwMDE2NyAwMDAwMCBuIAowMDAwMDAwMjk4IDAwMDAwIG4gCjAwMDAwMDAzNjggMDAwMDAgbiAKMDAwMDAwMDUwOSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDgKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKL0lEIFsgPDYyMzg2NjYyMzczNDMzMzAzODMwNjQ2NDY1Mzk2MjY2MzM2MTYyMzIzNzMzMzQzNDM4NjUzNzM2NjYzNjM4NjE+IDw2MjM4NjY2MjM3MzQzMzMwMzgzMDY0NjQ2NTM5NjI2NjMzNjE2MjMyMzczMzM0MzQzODY1MzczNjY2MzYzODYxPiBdCi9FbmNyeXB0IDcgMCBSCj4+CnN0YXJ0eHJlZgo3MjQKJSVFT0YK'; // Rent and Groceries, with a password
const FORM = 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgKHB5cGRmKQo+PgplbmRvYmoKMiAwIG9iago8PAovVHlwZSAvUGFnZXMKL0NvdW50IDEKL0tpZHMgWyA0IDAgUiBdCj4+CmVuZG9iagozIDAgb2JqCjw8Ci9UeXBlIC9DYXRhbG9nCi9QYWdlcyAyIDAgUgovQWNyb0Zvcm0gPDwKL0ZpZWxkcyBbIDcgMCBSIDggMCBSIF0KPj4KPj4KZW5kb2JqCjQgMCBvYmoKPDwKL1R5cGUgL1BhZ2UKL1Jlc291cmNlcyA8PAovRm9udCA8PAovRiA1IDAgUgo+Pgo+PgovTWVkaWFCb3ggWyAwLjAgMC4wIDQwMCAzMDAgXQovUGFyZW50IDIgMCBSCi9Db250ZW50cyA2IDAgUgovQW5ub3RzIFsgNyAwIFIgOCAwIFIgXQo+PgplbmRvYmoKNSAwIG9iago8PAovVHlwZSAvRm9udAovU3VidHlwZSAvVHlwZTEKL0Jhc2VGb250IC9IZWx2ZXRpY2EKPj4KZW5kb2JqCjYgMCBvYmoKPDwKL0xlbmd0aCA3NAo+PgpzdHJlYW0KQlQgL0YgMTIgVGYgNDAgMjUwIFRkIChSZW50KSBUaiBFVApCVCAvRiAxMiBUZiA0MCAyMjAgVGQgKEdyb2NlcmllcykgVGogRVQKZW5kc3RyZWFtCmVuZG9iago3IDAgb2JqCjw8Ci9UeXBlIC9Bbm5vdAovU3VidHlwZSAvV2lkZ2V0Ci9GVCAvVHgKL1QgKGEwKQovViAoMVwwNTQ0NTBcMDU2MDApCi9GIDQKL1JlY3QgWyAyMDAgMjQ1IDMwMCAyNjMgXQo+PgplbmRvYmoKOCAwIG9iago8PAovVHlwZSAvQW5ub3QKL1N1YnR5cGUgL1dpZGdldAovRlQgL1R4Ci9UIChhMSkKL1YgKDQwMCkKL0YgNAovUmVjdCBbIDIwMCAyMTUgMzAwIDIzMyBdCj4+CmVuZG9iagp4cmVmCjAgOQowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA1NCAwMDAwMCBuIAowMDAwMDAwMTEzIDAwMDAwIG4gCjAwMDAwMDAyMDIgMDAwMDAgbiAKMDAwMDAwMDM1NyAwMDAwMCBuIAowMDAwMDAwNDI3IDAwMDAwIG4gCjAwMDAwMDA1NTEgMDAwMDAgbiAKMDAwMDAwMDY2OSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDkKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKPj4Kc3RhcnR4cmVmCjc3NgolJUVPRgo='; // the same two names, their amounts in form fields

const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
async function open(page: Page, sample = 'Explore sample data') {
  await page.goto('/');
  await page.getByRole('button', { name: sample }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await go(page, '/budget');
  await page.getByTestId('budget-pdf').click();
}
async function pdf(page: Page, rows: string[][], extra = '') {
  const p = await page.context().newPage();
  await p.setContent(`<table style="font:12px Arial" cellpadding=5>${rows.map((r) => `<tr>${r.map((c, i) => `<td style="${i ? 'text-align:right;width:90px' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>${extra}`);
  const buffer = await p.pdf({ format: 'Letter' });
  await p.close();
  return buffer;
}
const choose = (page: Page, name: string, buffer: Buffer) => page.getByTestId('pdf-file').setInputFiles({ name, mimeType: 'application/pdf', buffer });
const ROWS = [['Category', 'Budget', 'Actual'], ['INCOME', '', ''], ['Paycheck', '4,200', '4,200'], ['EXPENSES', '', ''], ['Rent', '1,450', '1,450'], ['Food', '450', '512'], ['Dog walker', '80', '80'], ['Electricity', '90', '70'], ['Water', '45', '40'], ['Total expenses', '2,115', '2,152']];
const line = (page: Page, name: string) => page.getByTestId('pdf-line').filter({ has: page.getByText(name, { exact: true }) });

for (const width of [390, 1280]) test(`a budget from a PDF at ${width}: read here, checked, saved together and undone`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  const requests: string[] = [], errors: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await open(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Budget from a PDF');
  expect(requests.some((u) => u.includes('budgetPdf'))).toBe(false); // the reader is fetched only for a file

  await choose(page, 'mine.pdf', await pdf(page, ROWS));
  await expect(page.getByTestId('pdf-found')).toHaveText('6 lines found');
  await expect(page.getByTestId('pdf-found')).toBeFocused();
  await expect(page.getByTestId('pdf-total')).toContainText('$2,115.00');
  await expect(page.getByLabel('Category for Food')).toHaveValue('cat_groceries');
  await expect(page.getByLabel('Monthly amount for Food')).toHaveValue('450.00');
  await expect(line(page, 'Paycheck')).toContainText('It isn’t part of a budget');
  await expect(page.getByTestId('pdf-plan')).toContainText('$135.00'); // electricity and water are both utilities
  await expect(page.getByTestId('pdf-save-btn')).toHaveText('Save 3 budgets');
  await expect(page.getByLabel('Use Dog walker')).not.toBeChecked();

  // another column, then a corrected amount, a new category and a line left out
  await page.getByLabel('Amounts to use').selectOption({ label: 'Actual' });
  await expect(page.getByLabel('Monthly amount for Food')).toHaveValue('512.00');
  await page.getByLabel('Amounts to use').selectOption({ label: 'Budget' });
  await page.getByLabel('Category for Dog walker').selectOption({ label: 'New category: Dog walker' });
  await expect(page.getByLabel('Use Dog walker')).toBeChecked();
  await page.getByLabel('Monthly amount for Food').fill('500');
  await page.getByLabel('Use Water').uncheck();
  await expect(page.getByTestId('pdf-sum')).toHaveText('$2,120.00');
  await page.getByLabel('Monthly amount for Food').fill('abc');
  await expect(page.getByTestId('pdf-save-btn')).toBeDisabled();
  await page.getByLabel('Monthly amount for Food').fill('500');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

  await page.getByTestId('pdf-save-btn').click();
  await expect(page).toHaveURL(/\/budget$/);
  const main = page.getByRole('main');
  await expect(main.getByText('Dog walker')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByText('Dog walker')).toHaveCount(0);
  expect(requests.filter((u) => !/^(http:\/\/localhost|data:|blob:)/.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('files that cannot be read say why, and the next file still works', async ({ page }) => {
  await open(page);
  const err = page.getByTestId('pdf-error');
  await choose(page, 'notes.pdf', Buffer.from('just words'));
  await expect(err).toContainText('This isn’t a PDF');
  await choose(page, 'locked.pdf', Buffer.from(LOCKED, 'base64'));
  await expect(err).toContainText('has a password');
  await choose(page, 'broken.pdf', Buffer.from('%PDF-1.7\nnothing here'));
  await expect(err).toContainText('couldn’t read this PDF');
  await choose(page, 'scan.pdf', await pdf(page, [], '<svg width="300" height="100"><rect width="200" height="50"/></svg>'));
  await expect(err).toContainText('This PDF is a picture');
  await choose(page, 'letter.pdf', await pdf(page, [['Hello, this is a letter.']]));
  await expect(err).toContainText('No budget lines found');
  await choose(page, 'form.pdf', Buffer.from(FORM, 'base64'));
  await expect(page.getByLabel('Monthly amount for Rent')).toHaveValue('1450.00');
  await expect(page.getByLabel('Monthly amount for Groceries')).toHaveValue('400.00');
  await expect(err).toHaveCount(0);
});

test('without the reader, the message blames neither the file nor the person', async ({ page }) => {
  await page.route(/budgetPdf\.worker/, (r) => r.abort());
  await open(page);
  await choose(page, 'mine.pdf', await pdf(page, ROWS));
  await expect(page.getByTestId('pdf-error')).toContainText('couldn’t open its PDF reader');
});

test.describe('in Spanish', () => {
  test.use({ locale: 'es-MX', viewport: { width: 320, height: 700 }, colorScheme: 'dark' });
  test('the whole screen is in Spanish and fits 320', async ({ page }) => {
    await open(page, 'Explorar datos de ejemplo');
    await choose(page, 'mio.pdf', await pdf(page, [['Concepto', 'Presupuesto'], ['Renta', '6.500,00'], ['Comida', '3.200,00'], ['Clases de guitarra', '600,00'], ['Total de gastos', '10.300,00']]));
    await expect(page.getByTestId('pdf-found')).toHaveText('3 líneas encontradas');
    await expect(page.getByTestId('pdf-total')).toContainText('$10,300.00');
    await expect(page.getByLabel('Categoría de Comida')).toHaveValue('cat_groceries');
    await expect(page.getByTestId('pdf-save-btn')).toHaveText('Guardar 2 presupuestos');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await page.getByRole('main').innerText()).not.toMatch(/\b(Budget|Save|Choose|lines|Left out|New category)\b/);
  });
});
