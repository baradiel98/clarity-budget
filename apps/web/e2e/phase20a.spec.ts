import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 20a (owner: "available in 2 languages … EVERYTHING the landing page too"): Settings → Language. Español switches
 * the app frame, Home and Settings at once without locking or leaving the sample data; it is kept on this device and
 * applies on the next visit before anything is opened; System follows the browser's language. Amounts keep "$" and the
 * decimal point.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);

async function sample(page: Page, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}

test('Español from Settings: frame, Home and Settings change at once; the sample data stays open', async ({ page }) => {
  await sample(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await go(page, '/settings#preferences');
  const lang = page.getByRole('group', { name: 'Language' });
  await expect(lang.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
  await lang.getByRole('button', { name: 'Español' }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'es-419');
  // still on Settings, now in Spanish, and the choice shows as selected
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'Español' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Estilo de barras' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  for (const name of ['Inicio', 'Movimientos', 'Presupuesto', 'Planificación', 'Reportes']) await expect(nav.getByRole('link', { name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agregar movimiento' }).first()).toBeVisible();

  await nav.getByRole('link', { name: 'Inicio' }).click();
  // the sample data is still open (the language change does not lock or reload), amounts unchanged
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Viernes, 13 nov');
  await expect(page.getByRole('heading', { name: 'Disponible para gastar' })).toBeVisible();
  await expect(page.getByTestId('home-afford')).toHaveText('¿Me alcanza para esto?');
  await expect(page.getByRole('heading', { name: 'Lo que sigue' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tu banco debería mostrar' })).toBeVisible();
  await expect(page.getByText('Datos de ejemplo.')).toBeVisible();

  // back to English
  await go(page, '/settings#preferences');
  await page.getByRole('group', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});

test('the choice is kept on this device and applies before unlocking; System follows the browser', async ({ page }) => {
  await sample(page);
  await go(page, '/settings#preferences');
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-419');
  expect(await page.evaluate(() => localStorage.getItem('clarity.language'))).toBe('es');
  // a new visit (sample data is not kept): the first screen is already Spanish
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-419');
  // System clears the stored choice and follows the browser (English here)
  await page.evaluate(() => localStorage.removeItem('clarity.language'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test.describe('a Spanish browser', () => {
  test.use({ locale: 'es-MX' });
  test('System shows Spanish with nothing chosen', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-419');
  });
});

test('phone: the tab bar and menu are in Spanish and fit', async ({ page }) => {
  await sample(page, 390);
  await go(page, '/settings#preferences');
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Español' }).click();
  const tabs = page.getByRole('navigation', { name: 'Principal (compacta)' });
  for (const name of ['Inicio', 'Movimientos', 'Presupuesto', 'Planificación', 'Reportes']) await expect(tabs.getByRole('link', { name })).toBeVisible();
  // every tab label fits its tab (no label wider than its tab)
  const overflow = await tabs.locator('.tab').evaluateAll((els) => els.filter((e) => { const l = e.querySelector('.tab-label') as HTMLElement | null; return !!l && l.scrollWidth > e.clientWidth + 0.5; }).length);
  expect(overflow).toBe(0);
  await page.getByRole('button', { name: 'Más' }).click();
  await expect(page.getByRole('dialog', { name: 'Más' }).getByRole('link', { name: 'Patrimonio neto' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Más' }).getByRole('button', { name: 'Bloquear' })).toHaveCount(0); // sample data: no Lock
});
