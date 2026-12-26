import { expect, test, type Page } from './test';
import { fresh, lowestContrast, onboard, PASS, startOver, toDashboard, uncovered } from './helpers';

/** Phase 65 (owner): the recovery key's Copy says what happened; no control is off without its reason beside it; two presses on Download are two files. */
const go = async (page: Page, path: string) => { await uncovered(page); await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path); };
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function sample(page: Page, path = '/') {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  if (path !== '/') await go(page, path);
}
async function toKey(page: Page) {
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('recovery-key')).toBeVisible();
}
/** Every control that is off and can be seen, without a reason that can be seen: nothing should be left. */
const unexplained = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>(':is(main, [role=dialog], form) :is(button, input, select, textarea):disabled')]
  .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && getComputedStyle(e).visibility !== 'hidden' && e.getAttribute('aria-busy') !== 'true'; })
  .filter((e) => !(e.getAttribute('aria-describedby') ?? '').split(' ').some((id) => { const n = id ? document.getElementById(id) : null; return !!n?.textContent?.trim() && n.getBoundingClientRect().height > 10 && getComputedStyle(n).visibility !== 'hidden'; }))
  .map((e) => `${location.pathname}${location.hash}: ${e.getAttribute('aria-label') ?? (e.textContent!.trim() || e.type)}`));

const REFUSE = { refused: () => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')); }, missing: () => { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); } };

for (const width of [360, 390, 440]) test(`setup, ${width} px: Copy says the key is copied only when it is`, async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width, height: 844 });
  await fresh(page);
  await toKey(page);
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await expect(page.getByTestId('key-copied')).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByTestId('key-copied')).toHaveText('Recovery key copied. Paste it somewhere safe now.');
  await expect(page.getByTestId('key-copied')).toHaveAttribute('role', 'status');
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  expect(await wide(page)).toBeLessThanOrEqual(0);
});

for (const how of ['refused', 'missing'] as const) for (const width of [360, 440]) test(`setup, ${width} px: the browser's clipboard is ${how}: it says so, what to do instead, and that works`, async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width, height: 844 });
  await fresh(page);
  await toKey(page);
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.evaluate(() => navigator.clipboard.writeText('something older'));
  const read = await page.evaluateHandle(() => { const c = navigator.clipboard; return () => c.readText(); });
  await page.evaluate(REFUSE[how]);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const said = page.getByTestId('key-not-copied');
  await expect(said).toContainText('Not copied: your browser didn’t allow it.');
  await expect(said).toContainText('press and hold the key above, then choose Copy');
  await expect(said).toHaveAttribute('role', 'alert');
  await expect(page.getByTestId('key-copied')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copied' })).toHaveCount(0);
  expect(await read.evaluate((f) => f())).toBe('something older');
  await page.keyboard.press('Control+C'); // the key is selected already: what the message says to do
  expect(await read.evaluate((f) => f())).toBe(key);
  expect(await wide(page)).toBeLessThanOrEqual(0);
});

for (const scheme of ['light', 'dark'] as const) for (const [width, height] of [[360, 640], [390, 844]] as const) test(`setup, ${width}×${height} (${scheme}): what Copy says and a wrong last group can be read, clear of the sun`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await fresh(page);
  await toKey(page);
  await page.evaluate(REFUSE.refused);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await page.getByLabel(/type the last group/).fill('????');
  const read = async (what: string) => { await page.locator(what).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200); const lines = await lowestContrast(page, what); expect(lines.length, what).toBeGreaterThan(0); for (const t of lines) expect(t.low, t.text ?? '').toBeGreaterThanOrEqual(4.5); };
  await read('[data-testid=key-not-copied] span');
  await read('.en-code .error-text');
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await read('[data-testid=key-copied] span');
});

test('Settings: a new recovery key says when it could not be copied, then that it was; a wrong last group says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  await go(page, '/settings');
  await go(page, '/settings#security');
  await page.getByRole('button', { name: 'Create new key' }).click();
  const box = page.getByRole('dialog');
  const key = (await box.getByTestId('recovery-key').textContent())!;
  await page.evaluate(() => { const c = navigator.clipboard, real = c.writeText.bind(c); let n = 0; c.writeText = (t) => (n++ ? real(t) : Promise.reject(new DOMException('no', 'NotAllowedError'))); });
  await box.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(box.getByTestId('key-not-copied')).toBeVisible();
  await box.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(box.getByTestId('key-copied')).toBeVisible();
  await expect(box.getByTestId('key-not-copied')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  const last = key.split('-').pop()!, field = box.getByLabel(/type the last group/), done = box.getByRole('button', { name: "I've saved it" });
  await field.fill([...last].map((ch) => (ch === 'A' ? 'B' : 'A')).join(''));
  await expect(box.getByText('That doesn’t match the last group of the key above. Check it and type it again.')).toBeVisible();
  await expect(done).toBeDisabled();
  await field.fill(last);
  await expect(done).toBeEnabled();
});

const PAGES = ['/', '/transactions', '/transactions/review', '/planning', '/budget', '/reports', '/insights', '/net-worth', '/balance', '/ask', '/capture', '/import', '/what-if', '/privacy', '/settings#accounts', '/settings#categories', '/settings#household', '/settings#preferences', '/settings#security', '/settings#backup', '/settings#imports', '/settings#data'];
const sweep = async (page: Page) => {
  const left: string[] = [];
  for (const path of PAGES) { if (path.includes('#')) await go(page, '/settings'); await go(page, path); await page.waitForTimeout(350); left.push(...(await unexplained(page))); expect(await wide(page), path).toBeLessThanOrEqual(0); }
  return left;
};
test('no control is off without its reason beside it: every screen of the sample', async ({ page }) => { test.slow(); await sample(page); expect(await sweep(page)).toEqual([]); });
test('no control is off without its reason beside it: every screen of a real budget, and its forms', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
  expect(await sweep(page)).toEqual([]);
  await go(page, '/settings#backup');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('#restore-why')).toHaveText('Choose the backup file first.');
  expect(await unexplained(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await go(page, '/settings#accounts');
  await page.getByRole('button', { name: /^Update balance/ }).first().click();
  const save = page.getByRole('dialog').getByRole('button', { name: /^(Record adjustment|Confirm balance)$/ });
  await page.getByRole('dialog').getByRole('textbox').first().fill('');
  await expect(page.locator('#balance-why')).toHaveText('Enter the balance your bank shows.');
  expect(await unexplained(page)).toEqual([]);
  await page.getByRole('dialog').getByRole('textbox').first().fill('1100');
  await expect(page.locator('#balance-why')).toHaveCount(0);
  await expect(save).toBeEnabled();
});

test('the reasons go when the control works, and nothing moves: Next month, Ask, Prepare, Approve, Import', async ({ page }) => {
  await sample(page, '/budget');
  const next = page.getByRole('button', { name: 'Next month' }), latest = page.locator('#budget-latest');
  await expect(latest).toHaveText('This is the latest month you can open.');
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(latest).toHaveCount(0);
  await expect(next).toBeEnabled();
  await next.click();
  await expect(latest).toBeVisible();

  await go(page, '/ask');
  const first = page.getByTestId('ask-suggestion').first();
  await expect(page.locator('#ask-why')).toHaveText('Type a question first, or pick one below.');
  await page.waitForTimeout(900); // the page has arrived
  const y = (await first.boundingBox())!.y;
  await page.getByTestId('ask-input').fill('How much did I spend last month?');
  await expect(page.locator('#ask-why')).toHaveCount(0);
  await expect(page.getByTestId('ask-submit')).toBeEnabled();
  expect((await first.boundingBox())!.y).toBe(y);

  await go(page, '/capture');
  await expect(page.locator('#capture-why')).toHaveText('Type something first, or pick an example.');
  await page.getByTestId('capture-text').fill('   ');
  await expect(page.locator('#capture-why')).toBeVisible();
  await page.getByTestId('capture-text').fill('Spent 23.50 at Target yesterday');
  await expect(page.locator('#capture-why')).toHaveCount(0);
  await page.getByTestId('capture-read').click();
  await expect(page.locator('.draft-foot')).toBeVisible();
  expect(await unexplained(page)).toEqual([]);

  await go(page, '/import');
  await page.getByRole('button', { name: 'Use the sample statement' }).click();
  await page.getByTestId('date-format').selectOption('');
  await expect(page.locator('#map-why')).toHaveText('Choose the date format above.');
  await page.getByTestId('date-format').selectOption({ index: 1 });
  await expect(page.locator('#map-why')).toHaveCount(0);
  await page.getByTestId('to-review').click();
  await page.getByRole('button', { name: 'Select none' }).click();
  await expect(page.locator('#rows-why')).toHaveText('Select at least one row to import.');
  expect(await unexplained(page)).toEqual([]);
});

test('Download twice saves two files: allowed on purpose (owner, 2026-12-26)', async ({ page }) => {
  await sample(page, '/import');
  const files: string[] = [];
  page.on('download', (d) => files.push(d.suggestedFilename()));
  await page.getByRole('button', { name: 'Download it as CSV' }).dblclick();
  await expect.poll(() => files.length).toBe(2);
});
