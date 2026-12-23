import { expect, test, type Page } from '@playwright/test';
import { fresh, PASS } from './helpers';

/** Phase 44: the starter page and the six setup pages, one sun. Dates here are the helpers' own: Thursday Sep 3, 2026. */
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const step = (page: Page, n: number) => expect(page.getByRole('img', { name: `Step ${n} of 6` })).toBeVisible();
/** Nothing typed or said inside the sun is cut by its edge: every corner of it is inside the circle. */
const inSun = (page: Page, what: string) => page.locator('.orb').first().evaluate((orb, sel) => {
  const o = orb.getBoundingClientRect(), r = o.width / 2, cx = o.left + r, cy = o.top + r;
  return [...orb.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0).every((b) => [b.left, b.right].every((x) => [b.top, b.bottom].every((y) => Math.hypot(x - cx, y - cy) <= r + 1)));
}, what);

async function toBalance(page: Page) {
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
  await page.getByRole('button', { name: "I've saved it" }).click();
  await expect(page.getByLabel('Current checking balance')).toBeVisible();
}

for (const [w, h, scheme] of [[320, 568, 'dark'], [390, 664, 'light'], [440, 956, 'dark'], [1280, 800, 'light']] as const) {
  test(`every setup page fits at ${w}×${h} (${scheme}): in order, from its top, never wider than the window`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await fresh(page);
    const seen = async (n: number) => {
      await step(page, n);
      expect(await page.evaluate(() => scrollY), `step ${n} opens at its top`).toBe(0);
      expect(await sideways(page), `step ${n}`).toBe(0);
      // no text or button of the page is cut at the sides
      expect(await page.locator('.en').evaluate((e) => [...e.querySelectorAll('h1, p, button, label, input, dt, dd, b')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 2 && (r.left < 0 || r.right > innerWidth); }).length), `step ${n}`).toBe(0);
    };
    await page.getByRole('button', { name: 'Get started' }).click();
    await seen(1);
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByLabel('Confirm passphrase').fill(PASS);
    await page.getByRole('button', { name: 'Continue' }).click();
    await seen(2);
    await page.getByLabel(/type the last group/).fill((await page.getByTestId('recovery-key').textContent())!.split('-').pop()!);
    await page.getByRole('button', { name: "I've saved it" }).click();
    await seen(3);
    // the longest sensible balance is still inside the sun, and still all of it
    await page.getByLabel('Current checking balance').fill('-12,345,678.90');
    expect(await inSun(page, 'label, .amount-wrap, .amount-note, .hint, small')).toBe(true);
    expect(await page.getByLabel('Current checking balance').evaluate((e: HTMLInputElement) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByLabel('Current checking balance').fill('1200');
    await page.getByRole('button', { name: 'Continue' }).click();
    await seen(4);
    expect(await inSun(page, 'label, .orb-d, em, input')).toBe(true);
    await page.getByLabel('Usual paycheck amount (optional)').fill('1800');
    await page.getByRole('button', { name: 'Continue' }).click();
    await seen(5);
    expect(await inSun(page, 'label, .orb-d, em, input')).toBe(true);
    await page.getByLabel('Amount', { exact: true }).fill('1450');
    await page.getByRole('button', { name: 'See my overview' }).click();
    await expect(page.getByTestId('go-dashboard')).toBeVisible();
    await seen(6);
    expect(await inSun(page, '.orb-k, .orb-v')).toBe(true);
  });
}

test('the passphrase: the sun rises with its strength, and the eye shows what was typed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  const field = page.getByLabel('Passphrase', { exact: true }), top = async () => (await page.locator('.orb').boundingBox())!.y;
  const low = await top();
  await field.fill('short');
  await expect(field).toHaveAccessibleDescription('Use at least 10 characters.');
  expect(await top()).toBe(low); // not good enough yet: it has not moved
  await field.fill('abcdefghijk');
  const fair = await top();
  expect(fair).toBeLessThan(low - 20);
  await field.fill(PASS);
  expect(await top()).toBeLessThan(fair);
  await expect(page.locator('.orb')).toHaveText('Strong passphrase.');
  await expect(field).toHaveAccessibleDescription('Strong passphrase.'); // said with the field too, not only drawn in the sun
  await expect(field).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show passphrase' }).click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(page.getByLabel('Confirm passphrase')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide passphrase' }).click();
  await expect(field).toHaveAttribute('type', 'password');
});

test('the recovery key: one text with its dashes; only its last group goes on, in any case', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!, last = key.split('-').pop()!;
  expect(key).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
  const next = page.getByRole('button', { name: "I've saved it" }), box = page.getByLabel(/type the last group/);
  await expect(next).toBeDisabled();
  await box.fill(last.slice(0, 3));
  await expect(next).toBeDisabled();
  await box.fill(last === '0000' ? '1111' : '0000');
  await expect(next).toBeDisabled();
  await box.fill(last.toLowerCase());
  await expect(page.locator('.en-boxes span')).toHaveText([...last]);
  await next.click();
  await step(page, 3);
});

test('the paycheck: the sun holds the next payday as it is changed; twice a month works it out; several are one card each', async ({ page }) => {
  await fresh(page);
  await toBalance(page);
  await page.getByLabel('Current checking balance').fill('1200');
  await page.keyboard.press('Enter'); // Enter goes on, as it did
  await step(page, 4);
  await page.getByLabel('Next payday').fill('2026-09-12');
  await expect(page.locator('.orb')).toContainText('12Saturday, September');
  await expect(page.locator('.en-later')).toHaveText('Sep 26Oct 10');
  await page.getByRole('radio', { name: 'Twice a month' }).check();
  await page.getByRole('radio', { name: '15th and last day' }).check();
  await expect(page.getByLabel('Next payday')).toHaveCount(0);
  await expect(page.locator('.orb')).toContainText('Next payday15Tuesday, September');
  await expect(page.locator('.en-later')).toHaveText('Sep 30Oct 15');
  await page.getByRole('button', { name: 'Add another paycheck' }).click();
  await expect(page.getByRole('button', { name: 'Add another paycheck' })).toBeFocused(); // the button did not go away under the hand
  await expect(page.getByRole('group', { name: /^Paycheck/ })).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove Paycheck 2' }).click();
  await expect(page.locator('.orb')).toContainText('15Tuesday, September'); // the first one kept what was chosen
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('Current checking balance')).toHaveValue('1200');
});

test('the longest balance stays in the sun on a small phone in Spanish too, from its first frame', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fresh(page);
  await page.getByRole('button', { name: 'Comenzar' }).click();
  await page.getByLabel('Frase de contraseña', { exact: true }).fill(PASS);
  await page.getByLabel('Confirmar frase de contraseña').fill(PASS);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel(/último grupo/).fill((await page.getByTestId('recovery-key').textContent())!.split('-').pop()!);
  await page.getByRole('button', { name: 'Ya la guardé' }).click();
  await page.getByLabel('Saldo actual de la cuenta de cheques').fill('-12,345,678.90');
  // the letters themselves, not the label's box, which is as wide as the sun allows
  expect(await page.locator('.orb').evaluate((orb) => {
    const o = orb.getBoundingClientRect(), r = o.width / 2, cx = o.left + r, cy = o.top + r, range = document.createRange();
    return [...orb.querySelectorAll('label, .amount-note, .hint, small')].flatMap((e) => { range.selectNodeContents(e); return [...range.getClientRects()]; }).concat([orb.querySelector('.amount-wrap')!.getBoundingClientRect()])
      .every((b) => [b.left, b.right].every((x) => [b.top, b.bottom].every((y) => Math.hypot(x - cx, y - cy) <= r + 1)));
  })).toBe(true);
});

test('the setup pages in Spanish', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await fresh(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entiende tu dinero. En privado.');
  await page.getByRole('button', { name: 'Comenzar' }).click();
  await expect(page.getByRole('img', { name: 'Paso 1 de 6' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mostrar frase de contraseña' })).toBeVisible();
  await page.getByLabel('Frase de contraseña', { exact: true }).fill(PASS);
  await page.getByLabel('Confirmar frase de contraseña').fill(PASS);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel(/último grupo/).fill((await page.getByTestId('recovery-key').textContent())!.split('-').pop()!);
  await page.getByRole('button', { name: 'Ya la guardé' }).click();
  await page.getByLabel('Saldo actual de la cuenta de cheques').fill('1200');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Próximo día de pago').fill('2026-09-12');
  await expect(page.locator('.orb')).toContainText('12Sábado, septiembre');
  await page.getByRole('button', { name: 'Omitir' }).click();
  await expect(page.locator('.orb')).toContainText('Fecha de vencimiento');
});
