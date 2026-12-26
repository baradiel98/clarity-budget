// The starter page's pictures (apps/web/public/shots): real screens of the built app on its sample data, English and
// Spanish, by day and by night. Run it again when Planning, Can I afford this? or Budget change:
//   npm run build -w @clarity/web && npx vite preview --outDir dist --port 4198 (in apps/web), then: node scripts/starter-shots.mjs http://localhost:4198
/* global process, URL, history, dispatchEvent, PopStateEvent, Image, document, Buffer, scrollBy */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] ?? 'http://localhost:4198';
const out = process.argv[3] ? new URL(`file://${process.argv[3]}/`) : new URL('../apps/web/public/shots/', import.meta.url);
mkdirSync(out, { recursive: true });
const HIDE = '.demo-bar, .demo-banner, .appbar, .tabbar, .tab-bar, .glass-bar, .bottom-bar { visibility: hidden !important }';
const browser = await chromium.launch();
const webp = await browser.newPage();
const TILE = '.ltile';
const T = { en: { demo: 'Explore sample data' }, es: { demo: 'Explorar datos de ejemplo' } };
await Promise.all(['en', 'es'].flatMap((lang) => ['light', 'dark'].map(async (scheme) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 1100 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, reducedMotion: 'reduce', locale: lang === 'es' ? 'es-MX' : 'en-US', timezoneId: 'America/New_York', serviceWorkers: 'block', bypassCSP: true });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00-05:00'));
  await page.goto(base);
  await page.getByRole('button', { name: T[lang].demo }).click();
  await page.getByTestId('safe-to-spend').waitFor();
  await page.addStyleTag({ content: HIDE });
  const go = async (to) => { await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, to); await page.waitForTimeout(700); };
  const snap = async (id, y) => {
    const png = await page.screenshot({ clip: { x: 0, y: Math.round(y), width: 390, height: 520 } });
    const b64 = await webp.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.82).split(',')[1]; }, `data:image/png;base64,${png.toString('base64')}`);
    writeFileSync(new URL(`${id}-${lang}-${scheme}.webp`, out), Buffer.from(b64, 'base64'));
  };
  const top = async (sel) => (await page.locator(sel).first().boundingBox()).y;
  const into = async (sel) => { await page.locator(sel).first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); if (!e.closest('[role=dialog]')) scrollBy(0, -90); }); await page.waitForTimeout(400); };
  await go('/planning');
  await page.getByTestId('tl-more').click();
  await page.waitForTimeout(500);
  const day = '[data-testid=tl-day]:nth-of-type(2)'; // the caption names paydays, bills and the balance after each: the days from the second on have all three
  await into(day);
  await snap('planning', (await top(day)) + 1);
  await go('/budget');
  await into(TILE);
  await snap('budget', (await top(TILE)) - 60);
  await go('/');
  await page.getByTestId('home-afford').click();
  await page.locator('[role=dialog] input').first().fill('120');
  await page.waitForTimeout(700);
  await snap('afford', (await top('[role=dialog] .dialog')) + 8); // from the price that is entered down to the answer
  await ctx.close();
})));
await browser.close();
