import { expect, type Page } from '@playwright/test';

export const PASS = 'river otter lantern';
export const TODAY = new Date('2026-09-03T10:00:00');

/** Fixed clock (Date only; timers keep running) and a clean origin. */
export async function fresh(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
}

/** Phase 62: a reload keeps the sample open, so a test that opens it a second time in the same tab ends the first one here. */
export async function startOver(page: Page) {
  if (page.url().startsWith('http')) await page.evaluate(() => sessionStorage.removeItem('clarity-sample'));
}

/** `realClock`: the browser's own day, for tests of timing; the fixed dates below would have passed. `refusedBillDate`: one that is refused first. */
export async function onboard(page: Page, opts: { withBill?: boolean; realClock?: boolean; refusedBillDate?: string } = {}) {
  const ahead = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
  await page.getByRole('button', { name: "I've saved it" }).click();
  await page.getByLabel('Current checking balance').fill('1200');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Next payday').fill(opts.realClock ? ahead(9) : '2026-09-12');
  await page.getByLabel('Usual paycheck amount (optional)').fill('1800');
  await page.getByRole('button', { name: 'Continue' }).click();
  if (opts.withBill === false) {
    await page.getByRole('button', { name: 'Skip' }).click();
  } else {
    await page.getByLabel('Name').fill('Rent');
    await page.getByLabel('Amount').fill('1400');
    if (opts.refusedBillDate) {
      await page.getByLabel('Due date').fill(opts.refusedBillDate);
      await page.getByRole('button', { name: 'See my overview' }).click();
      await expect(page.getByText('Choose a date today or later.')).toBeVisible();
    }
    await page.getByLabel('Due date').fill(opts.realClock ? ahead(28) : '2026-10-01');
    await page.getByRole('button', { name: 'See my overview' }).click();
  }
  await expect(page.getByTestId('overview-month-end')).toBeVisible();
  return key;
}

export async function toDashboard(page: Page) {
  await page.getByTestId('go-dashboard').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

/** Phase 23: on Home the recorded, month-end and lowest balances are under "Balance details", closed until opened. */
export async function openDetails(page: Page) {
  const d = page.getByTestId('balance-details');
  if ((await d.getAttribute('open')) === null) await d.locator('summary').first().click();
  await expect(page.getByTestId('month-end')).toBeVisible();
}

/** Phase 23: recent transactions are on Transactions (newest first), not on Home. */
export async function toTransactions(page: Page) {
  await page.evaluate(() => { history.pushState({}, '', '/transactions'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
  await expect(page.getByTestId('tx-totals')).toBeVisible();
}

/** Phase 30: a plain Add opens Quick add; the full form is one step further ("More options"). On What-if, and without an account, N opens it directly. */
export async function openFullForm(page: Page, press?: () => Promise<void>) {
  if (press) { await breath(page); await press(); } else await page.keyboard.press('n');
  const more = page.getByTestId('qa-more');
  await expect(more.or(page.getByTestId('save-tx')).first()).toBeVisible();
  if (await more.isVisible()) { await more.click(); await breath(page); } // the full form's own buttons lie where Quick add's were
  await expect(page.getByTestId('save-tx')).toBeVisible();
}

/** Phase 61: what closed has slid away, and the next press is a person's, not the second half of a double tap (lib/clickThrough.ts stops that one). */
export const breath = (page: Page) => page.waitForTimeout(900);

/** Phase 47 (owner's decision): a transaction opens as a page to read first; its form is behind Edit. */
export async function toEdit(page: Page, name?: string | RegExp) {
  const paper = page.getByRole('dialog', name === undefined ? {} : { name });
  await expect(paper.getByTestId('tx-amount')).toBeVisible();
  await expect(page.getByTestId('save-tx')).toHaveCount(0);
  await paper.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit transaction' })).toBeVisible();
}

export async function addExpense(page: Page, amount: string, merchant: string) {
  await openFullForm(page);
  await page.getByTestId('amount').fill(amount);
  await page.getByTestId('merchant').fill(merchant);
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/**
 * The phone tab bar is see-through, so its names are measured on the screen itself (Phase 11C; the earlier version worked
 * the colours out and, with reduced motion, compared with one backdrop only). Each backdrop in turn is painted right behind
 * the bar, the names are hidden, and the bar is photographed: a name's contrast is its colour against the worst pixel of
 * its own box, with the blur, tint and pill as drawn. Backdrops: this theme's page, card, accent and text, pure white, pure black.
 */
export async function tabLabelContrast(page: Page): Promise<{ over: string; name: string; current: boolean; ratio: number }[]> {
  // the settled colours: a theme change runs short colour transitions on the bar and its names
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  const { clip, tabs, backdrops } = await page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('.tabnav')!;
    const back = document.createElement('div');
    back.id = 'contrast-backdrop';
    Object.assign(back.style, { position: 'fixed', inset: '0', zIndex: getComputedStyle(nav).zIndex, transition: 'none', animation: 'none' });
    nav.before(back);
    const box = document.querySelector('.tabbar')!.getBoundingClientRect();
    const list = [...document.querySelectorAll<HTMLElement>('.tabbar .tab')];
    const found = list.map((t) => {
      const label = t.querySelector('.tab-label')!;
      const r = label.getBoundingClientRect();
      return { name: label.textContent!, current: t.getAttribute('aria-current') === 'page', color: getComputedStyle(label).color, x: r.x - box.x, y: r.y - box.y, w: r.width, h: r.height };
    });
    for (const t of list) t.style.setProperty('visibility', 'hidden', 'important');
    const root = getComputedStyle(document.documentElement);
    return { clip: { x: box.x, y: box.y, width: box.width, height: box.height }, tabs: found, backdrops: [...['--c-bg', '--c-surface', '--c-accent', '--c-text'].map((k) => [k, root.getPropertyValue(k).trim()]), ['white', '#fff'], ['black', '#000']] as [string, string][] };
  });
  const out: { over: string; name: string; current: boolean; ratio: number }[] = [];
  for (const [over, value] of backdrops) {
    await page.evaluate((v) => { document.getElementById('contrast-backdrop')!.style.background = v; }, value);
    const png = (await page.screenshot({ clip })).toString('base64');
    out.push(...await page.evaluate(async ({ png, tabs, over, width }) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const k = image.width / width; // device pixels per CSS pixel
      const lum = (r: number, g: number, b: number) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      return tabs.map((t) => {
        const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(t.color); // an opaque colour, or the measure would not hold
        if (!m) throw new Error(`unexpected colour ${t.color}`);
        const ink = lum(+m[1]!, +m[2]!, +m[3]!);
        const d = ctx.getImageData(Math.round(t.x * k), Math.round(t.y * k), Math.round(t.w * k), Math.round(t.h * k)).data;
        let ratio = Infinity;
        for (let i = 0; i < d.length; i += 4) { const u = lum(d[i]!, d[i + 1]!, d[i + 2]!); ratio = Math.min(ratio, (Math.max(ink, u) + 0.05) / (Math.min(ink, u) + 0.05)); }
        return { over, name: t.name, current: t.current, ratio: Math.round(ratio * 100) / 100 };
      });
    }, { png, tabs, over, width: clip.width }));
  }
  await page.evaluate(() => { document.getElementById('contrast-backdrop')!.remove(); document.querySelectorAll<HTMLElement>('.tabbar .tab').forEach((t) => t.style.removeProperty('visibility')); });
  return out;
}
export const tabLabelWorstContrast = async (page: Page): Promise<number> => Math.min(...(await tabLabelContrast(page)).map((x) => x.ratio));

/** Phase 25b: Clear is the default bar style; tests about another one pick it first (Settings → Bar style). */
export async function useBars(page: Page, name: 'Clear' | 'Liquid' | 'Classic') {
  const back = await page.evaluate(() => location.pathname);
  const go = (p: string) => page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, p);
  await go('/settings#preferences');
  const b = page.getByRole('group', { name: /^(Bar style|Estilo de barras)$/ }).getByRole('button', { name: { Clear: /^(Clear|Transparente)$/, Liquid: /^(Liquid|Líquido)$/, Classic: /^(Classic|Clásico)$/ }[name] });
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await go(back);
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe(name === 'Liquid' ? undefined : name.toLowerCase());
}
export const useLiquid = (page: Page) => useBars(page, 'Liquid');

/** A form that closed has slid away and the page under it answers again (lib/clickThrough.ts, rule 1): a test that changes the page by script gets there while it is still going down. */
export const uncovered = (page: Page) => page.evaluate(() => new Promise<void>((done) => { let n = 0; const next = () => { n = document.querySelector('.sheet-view') ? 0 : n + 1; if (n > 14) done(); else requestAnimationFrame(next); }; next(); }));

/** Planning on phones starts short (Phase 25): open everything a test looks inside. Wide screens have no folds. */
export async function openPlanning(page: Page) {
  await expect(page.locator('main h1').filter({ hasText: /^(Planning|Planificación)$/ })).toBeVisible(); // the sample data takes a moment to open on a busy machine
  await uncovered(page);
  for (const id of ['low-point-toggle', 'tl-more', 'paydays-more', 'plan-fold-income', 'plan-fold-bills', 'plan-fold-transfers']) {
    const b = page.getByTestId(id);
    if ((await b.count()) && (await b.getAttribute('aria-expanded')) === 'false') { await b.click(); await expect(b).toHaveAttribute('aria-expanded', 'true'); }
  }
}

/**
 * Phase 27 (Daybreak, the default look), hand-copied from the approved design, not read from the app: text #1C1930 /
 * #F7F6FF, second line #453F5F / #E8E7F5, accent #3F2A86 / #FFD3B5, main button #1C1930 with white / white with #14122A.
 * Phase 61: by night a pane is the sky's own dark, #0D1030 at 30 to 40 %, so its words keep 4.5:1.
 */
export const DAY = {
  light: { bg: 'rgb(207, 227, 255)', surface: 'rgb(249, 252, 255)', text: 'rgb(28, 25, 48)', second: 'rgb(69, 63, 95)', accent: 'rgb(63, 42, 134)', good: 'rgb(7, 75, 47)', bad: 'rgb(134, 13, 8)', line: 'rgba(28, 25, 48, 0.1)', cta: 'rgb(28, 25, 48)', ctaText: 'rgb(255, 255, 255)', glass: 'linear-gradient(155deg, rgba(255, 255, 255, 0.64), rgba(255, 255, 255, 0.42))' },
  dark: { bg: 'rgb(13, 16, 48)', surface: 'rgb(30, 33, 62)', text: 'rgb(247, 246, 255)', second: 'rgb(232, 231, 245)', accent: 'rgb(255, 211, 181)', good: 'rgb(169, 245, 205)', bad: 'rgb(255, 208, 203)', line: 'rgba(255, 255, 255, 0.13)', cta: 'rgb(255, 255, 255)', ctaText: 'rgb(20, 18, 42)', glass: 'linear-gradient(155deg, rgba(13, 16, 48, 0.3), rgba(13, 16, 48, 0.4))' },
} as const;
/** The bars' frost over the page: 64 % of the surface in light (Phase 11C), 52 % in dark (Clear), and the chosen tab's pill: 18 % of the accent. */
export const FROST = { light: 'color(srgb 0.976471 0.988235 1 / 0.64)', dark: 'color(srgb 0.117647 0.129412 0.243137 / 0.52)' } as const;
export const LENS = { light: 'color(srgb 0.247059 0.164706 0.52549 / 0.18)', dark: 'color(srgb 1 0.827451 0.709804 / 0.18)' } as const;
const DAY_SKY = { light: ['#CFE3FF', '#FFB48A', '#FF9FB4', '#8FC4FF', '#FFE2A3'], dark: ['#0D1030', '#6A2C62', '#2B2F86', '#0D4A63', '#8A3D43'] };
/** The lowest contrast of an opaque text colour ("rgb(…)") written straight on the sky, over any of its five colours. */
export function skyContrast(color: string, scheme: 'light' | 'dark' = 'light'): number {
  const m = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!m) return 0; // see-through or missing: fail
  const lum = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
  const t = lum(m.slice(1).map(Number));
  return Math.min(...DAY_SKY[scheme].map((h) => { const [a, b] = [t, lum([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)))].sort((x, y) => y - x); return (a! + 0.05) / (b! + 0.05); }));
}

/** Phase 12B: does `leave` on a screen with unsaved work: Clarity must ask exactly this once, and the answer is to leave. */
export async function leaveAnyway(page: Page, question: RegExp, leave: () => Promise<unknown>) {
  const asked: string[] = [];
  const onDialog = (d: import('@playwright/test').Dialog) => { asked.push(d.message()); void d.accept(); };
  page.on('dialog', onDialog);
  await leave();
  await expect.poll(() => asked).toEqual([expect.stringMatching(question)]);
  page.off('dialog', onDialog);
}

/** The Clear bar as a browser without WebGL2 has it: the frosted bar. With WebGL2 its glass is drawn (clear-glass.spec.ts). */
export const withoutWebGL2 = (page: Page) => page.addInitScript(() => {
  const own = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return k === 'webgl2' ? null : (own as (...x: unknown[]) => unknown).call(this, k, ...a); } as typeof own;
});

/** Phase 37: Settings is a list and one section at a time; every screen check covers the list and all eight. */
export const SETTINGS = ['/settings', ...['accounts', 'household', 'categories', 'preferences', 'security', 'backup', 'imports', 'data'].map((s) => `/settings#${s}`)];
/** Opens a section from the list as a person would (on a phone, back to the list first). */
export async function section(page: Page, name: 'Accounts' | 'Household' | 'Categories' | 'Preferences' | 'Security' | 'Backup & export' | 'Import history' | 'Privacy & data') {
  const link = page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name });
  if (!(await link.isVisible())) await page.getByRole('main').getByRole('button', { name: 'Settings', exact: true }).click();
  await link.click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
}

/** Phase 49: the lowest contrast of the words matching `sel` against every point that lies under them, as drawn. */
export async function lowestContrast(page: Page, sel: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const words = await page.evaluate((q) => [...document.querySelectorAll<HTMLElement>(q)].map((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    const b = (e instanceof HTMLInputElement ? e : r).getBoundingClientRect();
    // a field has its own ground; at a date's right end is the browser's little calendar
    return { x: b.x, y: b.y, width: b.width - ((e as HTMLInputElement).type === 'date' ? 44 : 0), height: b.height, ink: getComputedStyle(e).color, text: (e as HTMLInputElement).value ?? e.textContent };
  }).filter((b) => b.width > 2 && b.height > 2 && b.y >= 0 && b.y + b.height <= innerHeight), sel);
  await page.evaluate((q) => document.querySelectorAll<HTMLElement>(q).forEach((e) => [e, ...e.querySelectorAll<HTMLElement>('*')].forEach((x) => { x.style.setProperty('color', 'transparent', 'important'); x.style.setProperty('transition', 'none', 'important'); })), sel);
  await page.waitForTimeout(80);
  const src = (await page.screenshot({ scale: 'css' })).toString('base64');
  await page.evaluate((q) => document.querySelectorAll<HTMLElement>(q).forEach((e) => [e, ...e.querySelectorAll<HTMLElement>('*')].forEach((x) => { x.style.removeProperty('color'); x.style.removeProperty('transition'); })), sel);
  return page.evaluate(async ([png, list]) => {
    const lum = (r: number, g: number, b: number) => { const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const i = new Image();
    i.src = `data:image/png;base64,${png}`;
    await i.decode();
    const g = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d')!;
    g.drawImage(i, 0, 0);
    return list.map((w) => {
      const [r, gr, b] = w.ink.match(/[\d.]+/g)!.map(Number), t = lum(r!, gr!, b!), d = g.getImageData(w.x, w.y, w.width, w.height).data;
      let low = 99;
      for (let k = 0; k < d.length; k += 4) { const l = lum(d[k]!, d[k + 1]!, d[k + 2]!); low = Math.min(low, (Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05)); }
      return { text: w.text, low: Math.round(low * 100) / 100 };
    });
  }, [src, words] as const);
}
