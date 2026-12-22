import { expect, type Page } from '@playwright/test';

export const PASS = 'river otter lantern';
export const TODAY = new Date('2026-09-03T10:00:00');

/** Fixed clock (Date only; timers keep running) and a clean origin. */
export async function fresh(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
}

export async function onboard(page: Page, opts: { withBill?: boolean } = {}) {
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
  await page.getByRole('button', { name: "I've saved it" }).click();
  await page.getByLabel('Current checking balance').fill('1200');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Next payday').fill('2026-09-12');
  await page.getByLabel('Usual paycheck amount (optional)').fill('1800');
  await page.getByRole('button', { name: 'Continue' }).click();
  if (opts.withBill === false) {
    await page.getByRole('button', { name: 'Skip' }).click();
  } else {
    await page.getByLabel('Name').fill('Rent');
    await page.getByLabel('Amount').fill('1400');
    await page.getByLabel('Due date').fill('2026-10-01');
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

export async function addExpense(page: Page, amount: string, merchant: string) {
  await page.keyboard.press('n');
  await page.getByTestId('amount').fill(amount);
  await page.getByTestId('merchant').fill(merchant);
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/**
 * Phase 10I: the phone tab bar is see-through glass, so "readable" is checked as contrast, not opacity: each tab label
 * colour against the bar's fill composited over the app's background, a card, the accent and body text (the darkest
 * and lightest things that scroll under it). Returns the lowest ratio found. (Blur is ignored, which only helps.)
 */
export async function tabLabelWorstContrast(page: Page): Promise<number> {
  // measure the settled colours: a theme change runs short colour transitions on the bar and its labels
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return page.evaluate(() => {
    const parse = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); return { r: m[0]!, g: m[1]!, b: m[2]!, a: m[3] ?? 1 }; };
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const over = (top: ReturnType<typeof parse>, bottom: ReturnType<typeof parse>) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
    const ratio = (x: ReturnType<typeof parse>, y: ReturnType<typeof parse>) => { const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p); return (l1! + 0.05) / (l2! + 0.05); };
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement('i'); document.body.append(probe);
    const resolve = (v: string) => { probe.style.color = v; return parse(getComputedStyle(probe).color); };
    const backdrops = ['--c-bg', '--c-surface', '--c-accent', '--c-text'].map((k) => resolve(root.getPropertyValue(k).trim()));
    probe.remove();
    const fill = parse(getComputedStyle(document.querySelector('.tabbar')!).backgroundColor);
    // the current tab's label also sits on the lens: layer its fill (when it has a plain colour) over the bar's
    const lensEl = document.querySelector('.tabbar .tab-lens');
    const lens = lensEl ? parse(getComputedStyle(lensEl).backgroundColor) : null;
    const labels = [...document.querySelectorAll('.tabbar .tab')].map((t) => ({ c: parse(getComputedStyle(t).color), current: t.getAttribute('aria-current') === 'page' }));
    let worst = Infinity;
    for (const bd of backdrops) for (const l of labels) {
      const under = over(fill, bd);
      worst = Math.min(worst, ratio(l.c, l.current && lens && lens.a > 0 ? over(lens, under) : under));
    }
    return worst;
  });
}

/** Phase 25b: Clear is the default bar style; tests about another one pick it first (Settings → Bar style). */
export async function useBars(page: Page, name: 'Clear' | 'Liquid' | 'Classic') {
  const back = await page.evaluate(() => location.pathname);
  const go = (p: string) => page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, p);
  await go('/settings');
  const b = page.getByRole('group', { name: /^(Bar style|Estilo de barras)$/ }).getByRole('button', { name: { Clear: /^(Clear|Transparente)$/, Liquid: /^(Liquid|Líquido)$/, Classic: /^(Classic|Clásico)$/ }[name] });
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await go(back);
  expect(await page.evaluate(() => document.documentElement.dataset.bars)).toBe(name === 'Liquid' ? undefined : name.toLowerCase());
}
export const useLiquid = (page: Page) => useBars(page, 'Liquid');

/** Planning on phones starts short (Phase 25): open everything a test looks inside. Wide screens have no folds. */
export async function openPlanning(page: Page) {
  for (const id of ['low-point-toggle', 'tl-more', 'paydays-more', 'plan-fold-income', 'plan-fold-bills', 'plan-fold-transfers']) {
    const b = page.getByTestId(id);
    if ((await b.count()) && (await b.getAttribute('aria-expanded')) === 'false') { await b.click(); await expect(b).toHaveAttribute('aria-expanded', 'true'); }
  }
}
