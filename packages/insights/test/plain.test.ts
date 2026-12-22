import { afterAll, describe, expect, it } from 'vitest';
import { buildDemoWorkspace } from '@clarity/data';
import { setLocale, type Transaction, type WorkspaceData } from '@clarity/shared';
import { buildInsightsView, buildSpendingView, buildUnusualView, INSIGHTS_PAGE, repeatedLine, spendingLine, unusualLine } from '../src';
import { INSIGHTS_TODAY, insightsWorkspace } from './fixtures/workspace';
import { SPENDING_TODAY, spendingWorkspace } from './fixtures/spending';
import { UNUSUAL_TODAY, unusualWorkspace } from './fixtures/unusual';

/** Phase 28: the plain sentence of each finding. The figures are the hand-worked ones of each fixture. */
const base = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
// the fixtures are made once, in English (they look accounts up by name); only the wording follows the language
const W = { repeated: insightsWorkspace(), spending: spendingWorkspace(base()), unusual: unusualWorkspace(base()) };
const inp = (d: WorkspaceData, today: string) => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, recurring: d.recurring, today, baseCurrency: d.settings.baseCurrency });
const repeated = (today = INSIGHTS_TODAY) => { const v = buildInsightsView(inp(W.repeated, today)); return Object.fromEntries([...v.likely, ...v.possible].map((c) => [c.payee, repeatedLine(c)])); };
const spending = (d: WorkspaceData = W.spending) => buildSpendingView(inp(d, SPENDING_TODAY)).cards.map((c) => [c.title, spendingLine(c)]);
const unusual = () => buildUnusualView(inp(W.unusual, UNUSUAL_TODAY)).cards.map((c) => [c.title, unusualLine(c)]);
const withExtra = () => { const d = W.spending; return { ...d, transactions: [...d.transactions, { ...d.transactions.find((t) => t.date === '2026-11-05')!, id: 'sp_extra', date: '2026-11-09' } as Transaction] }; };
afterAll(() => setLocale('en'));

describe('one plain sentence per finding', () => {
  it('repeated payments: the amount, how often and the last payment; a varying amount keeps its range', () => {
    setLocale('en');
    const r = repeated();
    expect(r['City Gym']).toBe('$45.00 every month. Last paid Nov 3.');
    expect(r['Lunch Club']).toBe('Every week, $12.00 to $15.50, typically $13.00. Last paid Nov 6.');
    expect(r['Musikdienst']).toMatch(/^€10\.99 every month\. Last paid /); // euros stay euros
  });
  it('spending: the recorded amount against the usual; $0.00 usual is said, never a percentage', () => {
    expect(spending()).toEqual([
      ['All recorded spending', '$730.00 in October 2026, $230.00 more than your usual $500.00.'],
      ['Costco', '$150.00 in October 2026. Your usual is $0.00.'],
      ['Groceries', '$500.00 in October 2026, $100.00 more than your usual $400.00.'],
      ['Uncategorized', '$80.00 in October 2026. Your usual is $0.00.'],
      ['Household', '$50.00 in October 2026. Your usual is $0.00.'],
      ['All recorded spending in EUR', '€300.00 in October 2026, €200.00 more than your usual €100.00.'],
    ]);
  });
  it('a month in progress says it is compared with the same days', () => {
    expect(spending(withExtra()).map((x) => x[1])).toContain('Nov 1-13, 2026: $400.00, $200.00 more than your usual $200.00 for the same days.');
  });
  it('unusual activity: what stands out, never that something is wrong', () => {
    expect(unusual()).toEqual([
      ['Cinema', 'Recorded 2 times on Tue, Nov 10, $28.00 each. They may be separate purchases.'],
      ['Corner Grocery', '$190.00 on Sun, Nov 8, more than you usually spend here.'],
      ['Furniture Hub', '$850.00 on Mon, Nov 2. Your first recorded purchase here, and larger than most of yours.'],
      ['Dining', '10 purchases in October 2026, more than usual.'],
      ['Daily Lunch', '8 purchases in October 2026, more than usual.'],
      ['Café Paris', '€150.00 on Mon, Nov 9, more than you usually spend here.'],
    ]);
  });
  it('no repeated payments: one line, naming what is left out because it is already scheduled', () => {
    expect(INSIGHTS_PAGE.noRepeated({ alreadyScheduledCount: 0 })).toBe('No repeated payments found');
    expect(INSIGHTS_PAGE.noRepeated({ alreadyScheduledCount: 4 })).toBe('No repeated payments found, apart from 4 already in your schedule');
  });
  it('in Spanish', () => {
    setLocale('es');
    expect(repeated()['City Gym']).toBe('$45.00 cada mes. Último pago: 3 nov.');
    expect(repeated()['Lunch Club']).toBe('Cada semana, $12.00 a $15.50, normalmente $13.00. Último pago: 6 nov.');
    expect(spending()[0]![1]).toBe('$730.00 en octubre de 2026, $230.00 más que lo habitual: $500.00.');
    expect(spending()[1]![1]).toBe('$150.00 en octubre de 2026. Lo habitual es $0.00.');
    const u = unusual().map((x) => x[1]!);
    expect(u[0]).toMatch(/^Registrado 2 veces el mar.*, \$28\.00 cada vez\. Pueden ser compras distintas\.$/);
    expect(u[3]).toBe('10 compras en octubre de 2026, más de lo habitual.');
    expect(INSIGHTS_PAGE.noRepeated({ alreadyScheduledCount: 1 })).toBe('No se encontraron pagos repetidos, aparte de 1 que ya está en tu programación');
    expect([...Object.values(repeated()), ...spending(withExtra()).map((x) => x[1]!), ...u].join(' ')).not.toMatch(/\b(the|every|usual is|more|less|paid|recorded|days)\b/i);
  });
});
