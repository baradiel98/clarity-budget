import { expect, test, type Page } from '@playwright/test';
import { SETTINGS } from './helpers';
import { scan, type Finding } from './spanish';

/**
 * Phase 20b (owner: "make sure every single part is spanish, I saw some parts in spanglish"): every screen and the main
 * dialogs, opened in Spanish with the sample data, at desktop and phone width, must show no English (detector in
 * spanish.ts). Before unlocking: Welcome and the setup steps.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const ROUTES = ['/', '/transactions', '/transactions/review', '/budget', '/planning', '/reports', '/balance', '/what-if', '/insights', '/net-worth', '/ask', '/capture', ...SETTINGS, '/import', '/privacy'];

async function spanishSample(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
  await page.goto('/');
}

const report = (f: Finding[]) => f.map((x) => `${x.where}: "${x.text}"  [${x.words.join(', ')}]`).join('\n');

for (const width of [1280, 390]) {
  test(`Spanish everywhere at ${width} px`, async ({ page }) => {
    test.setTimeout(240_000);
    const found: Finding[] = [];
    await spanishSample(page, width);
    await expect(page.getByRole('button', { name: /datos de ejemplo|sample data/i })).toBeVisible();
    await scan(page, 'welcome', found);
    await page.getByRole('button', { name: /datos de ejemplo|sample data/i }).click();
    await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
    for (const r of ROUTES) {
      await go(page, r);
      await page.waitForTimeout(400);
      await scan(page, r, found);
    }
    console.log(`FOUND ${found.length}\n${report(found)}`);
    expect(found, report(found)).toEqual([]);
  });
}
