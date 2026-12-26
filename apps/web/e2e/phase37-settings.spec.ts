import { expect, test, type Page } from './test';
import { fresh, onboard, openDetails, section, toDashboard, startOver } from './helpers';

/**
 * Phase 37 (owner: "redesign the settings area, make it better"): a list that says each section's state, and one section at
 * a time. Phones: they take turns, with a way back. From 1180 px: side by side. Every section keeps what was typed in it.
 */
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const nav = (page: Page) => page.getByRole('navigation', { name: 'Settings sections' });
const back = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Settings', exact: true });
const title = (page: Page, name: string) => page.getByRole('heading', { level: 2, name, exact: true });
const status = (page: Page, id: string) => page.getByTestId(`set-status-${id}`);

test('phone: a row opens its section at the top with its title focused; Settings and Back return to that row', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Settings' }).click();
  await expect(nav(page).getByRole('link')).toHaveCount(8);
  await expect(page.locator('.set-detail')).toBeHidden();
  const row = nav(page).getByRole('link', { name: 'Privacy & data' });
  await row.click();
  await expect(title(page, 'Privacy & data')).toBeFocused();
  await expect(nav(page)).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toHaveCount(1); // the screen keeps its name for assistive technology
  await back(page).click();
  await expect(row).toBeFocused();
  await row.click();
  await expect(title(page, 'Privacy & data')).toBeVisible();
  await page.goBack();
  await expect(row).toBeFocused();
  await page.goBack(); // the in-page way back added no steps: one more leaves Settings
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
});

test('links from other screens open their section; the sidebar’s Settings returns to the first', async ({ page }) => {
  await sample(page, 1280);
  await openDetails(page);
  await page.getByRole('button', { name: 'Edit accounts' }).click();
  await expect(title(page, 'Accounts')).toBeVisible();
  await section(page, 'Security');
  await expect(nav(page).getByRole('link', { name: 'Security' })).toHaveAttribute('aria-current', 'true');
  await expect(nav(page).locator('[aria-current]')).toHaveCount(1);
  await page.locator('.sidebar').getByRole('link', { name: 'Settings' }).click();
  await expect(title(page, 'Accounts')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});

test('the list says each section’s state, and follows a change at once', async ({ page }) => {
  await sample(page, 1280);
  await go(page, '/settings#preferences');
  await expect(status(page, 'accounts')).toHaveText('3 accounts');
  await expect(status(page, 'household')).toHaveText('No one added');
  await expect(status(page, 'categories')).toHaveText('14 in use');
  await expect(status(page, 'preferences')).toHaveText('Daybreak · System');
  await expect(status(page, 'security')).toHaveText('No recovery key');
  await expect(status(page, 'backup')).toHaveText('No backup yet');
  await expect(status(page, 'imports')).toHaveText('None yet');
  await page.getByTestId('look-lagoon').click();
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
  await expect(status(page, 'preferences')).toHaveText('Lagoon · Dark');
  await section(page, 'Categories');
  await page.getByRole('button', { name: 'Archive Groceries' }).click();
  await expect(status(page, 'categories')).toHaveText('13 in use · 1 archived');
  await expect(page.locator('#categories .card').filter({ has: page.getByRole('heading', { name: 'Archived' }) })).toContainText('Groceries');
  await page.getByRole('button', { name: 'Restore Groceries' }).click();
  await expect(status(page, 'categories')).toHaveText('14 in use');
});

test('a category’s name and icon are changed in Clarity’s own dialog; an empty name is refused', async ({ page }) => {
  await sample(page);
  await go(page, '/settings#categories');
  await page.getByRole('button', { name: 'Rename Dining out' }).click();
  const d = page.getByRole('dialog', { name: 'Edit Dining out' });
  await expect(d.getByLabel('Name')).toHaveValue('Dining out');
  await d.getByLabel('Name').fill('  ');
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d.getByRole('alert')).toHaveText('Give the category a name.');
  await d.getByLabel('Name').fill('Restaurants');
  await d.getByRole('button', { name: 'coffee', exact: true }).click();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toHaveCount(0);
  const row = page.locator('.set-cats li').filter({ hasText: 'Restaurants' });
  await expect(row.locator('svg[data-cat="coffee"]')).toBeVisible();
});

test('looking at another section loses nothing: a half-typed name stays, and Back asks before closing a dialog with changes', async ({ page }) => {
  await sample(page);
  await go(page, '/settings');
  await section(page, 'Household');
  await page.getByTestId('household-name').fill('Ale');
  await section(page, 'Accounts');
  await section(page, 'Household');
  await expect(page.getByTestId('household-name')).toHaveValue('Ale');

  await section(page, 'Accounts');
  await page.getByRole('button', { name: 'Add account' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Name').fill('Holiday fund');
  const asked: string[] = [];
  page.once('dialog', (q) => { asked.push(q.message()); void q.dismiss(); });
  await page.evaluate(() => history.back());
  await expect.poll(() => asked.length).toBe(1);
  await expect(d.getByLabel('Name')).toHaveValue('Holiday fund');
  await expect(page.getByRole('heading', { level: 2, name: 'Accounts', exact: true, includeHidden: true })).toHaveCount(1); // still there, behind the sheet
  await expect.poll(() => new URL(page.url()).hash).toBe('#accounts');
  page.once('dialog', (q) => void q.accept());
  await page.evaluate(() => history.back());
  await expect(d).toHaveCount(0);
  await expect(nav(page)).toBeVisible();
});

test('a real workspace: a backup waiting to be confirmed is still waiting after a look at another section', async ({ page }) => {
  await fresh(page);
  await onboard(page, { withBill: false });
  await toDashboard(page);
  await go(page, '/settings#backup');
  const dl = page.waitForEvent('download');
  await page.getByTestId('backup-btn').click();
  await dl;
  await expect(page.getByTestId('backup-check')).toBeVisible();
  await section(page, 'Security');
  await expect(status(page, 'backup')).toHaveText('No backup yet'); // nothing recorded by itself
  await section(page, 'Backup & export');
  await page.getByTestId('backup-check').getByRole('button', { name: 'I have the file' }).click();
  await expect(status(page, 'backup')).toHaveText(/^Last backup \w+ \d+, \d{4}$/);
});

test('Daybreak’s own panes, as on every other screen; more contrast makes them solid, with a line', async ({ page }) => {
  await sample(page);
  await go(page, '/settings');
  const pane = () => page.locator('.set-group').first().evaluate((e) => { const c = getComputedStyle(e); return { clear: c.backgroundImage.startsWith('linear-gradient(') && c.backgroundColor === 'rgba(0, 0, 0, 0)', radius: c.borderTopLeftRadius }; });
  expect(await pane()).toEqual({ clear: true, radius: '26px' });
  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(async () => (await pane()).clear).toBe(false);
  const line = () => page.locator('.set-group').first().evaluate((e) => { const c = getComputedStyle(e), t = document.createElement('i'); t.style.color = 'var(--c-border-strong)'; e.append(t); const strong = getComputedStyle(t).color; t.remove(); return [c.borderTopWidth, c.borderTopStyle, c.borderTopColor === strong]; });
  await expect.poll(line).toEqual(['1px', 'solid', true]);
});

for (const width of [320, 390, 768, 1280]) {
  test(`${width}px, Spanish: no row of the list runs into the next, and nothing is cut`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('clarity.language', 'es'));
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('button', { name: /datos de ejemplo/i }).click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
    await go(page, '/settings');
    const rows = page.locator('.settings-nav .nav-item');
    await expect(rows).toHaveCount(8);
    // each row holds its own words, so words of two rows can't meet
    expect(await rows.evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(), t = e.querySelector('.set-text')!.getBoundingClientRect(); return t.top < r.top || t.bottom > r.bottom || t.right > r.right || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent))).toEqual([]);
    // and the longest choices stay inside their switches
    await go(page, '/settings#preferences');
    await expect(page.getByRole('button', { name: 'Clásico' })).toBeVisible();
    expect(await page.locator('.set-form .segmented').evaluateAll((els) => els.flatMap((s) => [...s.querySelectorAll('.seg-label')].filter((l) => l.getBoundingClientRect().right > s.getBoundingClientRect().right - 8 || l.getBoundingClientRect().left < s.getBoundingClientRect().left + 8).map((l) => l.textContent)))).toEqual([]);
    if (width === 1280) expect((await page.locator('.sidebar-add svg').boundingBox())!.width).toBe(16);
  });
}

test('a section slides in without making the page wider than the phone, at any moment', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click(); await expect(page.locator('.shell')).toBeVisible();
  await page.evaluate(() => { history.pushState({}, '', '/settings'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
  const seen = await page.evaluate(async () => {
    const wide: number[] = [];
    let slid = false;
    document.querySelector<HTMLAnchorElement>('.settings-nav a[href*="accounts"]')!.click();
    for (const end = performance.now() + 600; performance.now() < end;) {
      await new Promise(requestAnimationFrame);
      wide.push(document.documentElement.scrollWidth);
      if (document.getAnimations().some((a) => (a as CSSAnimation).animationName === 'set-in')) slid = true;
    }
    return { most: Math.max(...wide), slid };
  });
  expect(seen).toEqual({ most: 320, slid: true });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`${scheme}: buttons that are switched off look flat, and their words keep 4.5:1 in all six colours (measured on the screen)`, async ({ page }) => {
    await sample(page, 390, scheme);
    await go(page, '/settings#preferences');
    const looks = await page.locator('.looks button').allInnerTexts();
    expect(looks).toHaveLength(6);
    for (const [i, look] of looks.entries()) {
      await go(page, '/settings#preferences');
      await page.locator('.looks button').nth(i).click();
      await go(page, '/settings#backup');
      const works = await page.getByRole('button', { name: 'Export CSV' }).evaluate((e) => getComputedStyle(e).backgroundColor);
      for (const name of ['Download backup', 'Restore']) {
        const button = page.getByRole('button', { name, exact: true });
        await expect(button).toBeDisabled();
        const style = await button.evaluate((e) => { const c = getComputedStyle(e); return { color: c.color, fill: c.backgroundColor, image: c.backgroundImage, shadow: c.boxShadow, opacity: c.opacity }; });
        expect(style).toMatchObject({ image: 'none', shadow: 'none', opacity: '1' });
        expect(style.fill).not.toBe(works); // not mistaken for one that works
        await button.evaluate((e) => e.style.setProperty('color', 'transparent', 'important'));
        const shot = (await button.screenshot()).toString('base64');
        await button.evaluate((e) => e.style.removeProperty('color'));
        const lowest = await page.evaluate(async ([png, color]) => {
          const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode();
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          const x = c.getContext('2d')!; x.drawImage(im, 0, 0);
          const d = x.getImageData(16, 8, im.width - 32, im.height - 16).data;
          const lum = (v: number[]) => { const [r, g, b] = v.map((n) => { const y = n / 255; return y <= 0.04045 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
          const t = lum(color!.match(/[\d.]+/g)!.slice(0, 3).map(Number));
          let low = 99;
          for (let k = 0; k < d.length; k += 4) { const b = lum([d[k]!, d[k + 1]!, d[k + 2]!]); low = Math.min(low, (Math.max(b, t) + 0.05) / (Math.min(b, t) + 0.05)); }
          return low;
        }, [shot, style.color] as const);
        expect(lowest, `${look}: ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}
