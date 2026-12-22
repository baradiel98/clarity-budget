import { StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { BUDGET_UI, buildBudgetView, buildReportsView, REPORTS_UI, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
// A small in-memory store: commands are the real shared ones (`updateCategory`), applied with `applyOps`.
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
let mockN = 0;
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply, CommandError: MockCommandError } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockData),
    useSession: () => ({ today: '2026-11-19', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' }, lock: jest.fn(), wipe: jest.fn() }),
    useStore: () => ({ store: {}, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => Op[] | { ops: Op[] }) => {
      try {
        const r = fn({ data: mockData, now: Date.UTC(2026, 10, 19, 12), today: '2026-11-19', newId: (p: string) => `${p}_t${++mockN}` });
        mockData = mockApply(mockData, Array.isArray(r) ? r : r.ops);
        mockListeners.forEach((l) => l());
        return { ok: true };
      } catch (e) {
        return { ok: false, errors: e instanceof MockCommandError ? (e as { issues: unknown }).issues : [{ field: 'form', message: String(e) }] };
      }
    },
  };
});

import { router } from 'expo-router';
import MoreTab from '../app/(tabs)/settings';
import BudgetScreen from '../app/(tabs)/budget';
import ReportsScreen from '../app/(tabs)/reports';
import { ThemeProvider } from '../src/ui/theme';
import { buildMixedCurrencyWorkspace, MIXED_TODAY } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 8G on mobile (component tests in Node; not a simulator or a device): Budget and Reports show exactly what the
 * shared views (the web's too) compute, in the base currency only, with other currencies named. Records and
 * hand-calculated values: packages/data/test/fixtures/mixed-currency.ts (USD base, EUR accounts active in the same months).
 */
const EUR_NOTE = 'Not included: 1 EUR account. Amounts in other currencies aren’t converted or added to USD totals.';
const text = (n: unknown): string => (n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : text((n as { children?: unknown }).children));
const content = (el: unknown) => text((el as { children: unknown }).children ?? el);
const press = async (el: Parameters<typeof fireEvent.press>[0]) => { await act(async () => { fireEvent.press(el); }); };
const withBudget = (d: WorkspaceData, id: string, cents: number | null): WorkspaceData => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, budgetCents: cents } : c)) });

beforeEach(() => { mockData = buildMixedCurrencyWorkspace(); (router.push as jest.Mock).mockClear(); });

describe('navigation', () => {
  it('Phase 11A: Budget and Reports are tabs (neither in More, no Back); More ends with Clarity Capture', async () => {
    const ui = await render(<MoreTab />);
    const json = JSON.stringify(ui.toJSON());
    const at = (id: string) => json.indexOf(`"testID":"${id}"`);
    expect(ui.queryByTestId('more-budget')).toBeNull();
    expect(ui.queryByTestId('more-reports')).toBeNull();
    expect(ui.queryByText('Reports')).toBeNull();
    expect([at('more-ask') > -1, at('more-ask') < at('more-capture')]).toEqual([true, true]);
    await ui.unmount();
    const r = await render(<ReportsScreen />);
    expect(r.queryByLabelText('Back to More')).toBeNull();
    expect(r.getByRole('header', { name: 'Reports' })).toBeTruthy();
    await r.unmount();
    const bud = await render(<BudgetScreen />);
    expect(bud.queryByLabelText('Back to More')).toBeNull();
    expect(bud.getByRole('header', { name: 'Budget' })).toBeTruthy();
    await bud.unmount();
  });
});

describe('Budget', () => {
  it('November (current month): USD only, EUR named; totals, rows, bars and the month mark match the shared view', async () => {
    const ui = await render(<BudgetScreen />);
    const v = buildBudgetView(mockData, MIXED_TODAY, '2026-11');
    expect(content(ui.getByTestId('budget-month'))).toBe('November 2026');
    // Phase 9A (audit M1): Spent is recorded through today: 160.00 + 75.00 = 235.00 → 265.00 left (it was 305.00 / 195.00
    // with the planned Nov 25 purchase counted as spent); the $70.00 is shown as planned
    expect(content(ui.getByTestId('budget-left'))).toBe('$265.00');
    expect(content(ui.getByTestId('budget-total'))).toBe('$500.00');
    expect(content(ui.getByTestId('budget-spent'))).toBe('$235.00');
    expect(content(ui.getByTestId('budget-planned'))).toBe(`${BUDGET_UI.plannedTotal('$70.00')} ${BUDGET_UI.plannedRule}`);
    expect(content(ui.getByTestId('budget-planned-cat_groceries'))).toBe('$70.00 planned');
    expect(content(ui.getByTestId('budget-status'))).toBe(BUDGET_UI.allWithin);
    expect(content(ui.getByTestId('currency-note'))).toBe(EUR_NOTE);
    expect(ui.getByTestId('budget-meter').props.accessibilityLabel).toBe(`${v.totalPct}% of the budget spent, ${v.monthPct}% of the month gone`);
    expect(ui.getByTestId('budget-meter').props.accessibilityLabel).toBe('47% of the budget spent, 63% of the month gone');
    // Phase 23: "Today" is written under the mark, at 63.33 % (19 of 30 days)
    const mark = ui.getByTestId('budget-today', { includeHiddenElements: true });
    expect(content(mark)).toBe('Today');
    expect(parseFloat(StyleSheet.flatten(mark.props.style).left)).toBeCloseTo(63, 0);
    const gro = ui.getByTestId('budget-cat_groceries');
    expect(content(gro)).toContain('$160.00 spent of $400.00'); // recorded through today (the $70.00 on Nov 25 is planned)
    expect(content(gro)).toContain('$240.00left');
    expect(within(gro).getByLabelText('40% of budget spent')).toBeTruthy();
    const din = ui.getByTestId('budget-cat_dining');
    expect(content(din)).toContain('$75.00 spent of $100.00');
    expect(content(din)).toContain('$25.00left');
    expect(within(din).getByLabelText('75% of budget spent')).toBeTruthy();
    // Phase 10L (as the web): budgeted first, then spending without a budget; categories with neither are collapsed
    const allRows = v.groups.flatMap(([, rows]) => rows);
    const idle = allRows.filter((r) => r.budgetCents === null && r.spentCents === 0 && !v.plannedByCategory.get(r.categoryId));
    expect(idle.length).toBeGreaterThan(0);
    for (const r of idle) expect(ui.queryByTestId(`budget-${r.categoryId}`)).toBeNull();
    await press(ui.getByTestId('budget-idle'));
    // a category without a budget says so and has no ring
    expect(content(ui.getByTestId('budget-cat_health'))).toContain(BUDGET_UI.notBudgeted);
    expect(within(ui.getByTestId('budget-cat_health')).queryByLabelText(/of budget spent/)).toBeNull();
    // every row the shared view lists is now on screen
    for (const r of allRows) expect(ui.getByTestId(`budget-${r.categoryId}`)).toBeTruthy();
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"testID":"budget-budgeted"')).toBeLessThan(json.indexOf('"testID":"budget-unbudgeted"'));
  });

  it('months: back to October (USD 80.00 groceries; EUR still named), Next is disabled on the current month', async () => {
    const ui = await render(<BudgetScreen />);
    expect(ui.getByTestId('budget-next').props.accessibilityState).toMatchObject({ disabled: true });
    await press(ui.getByTestId('budget-prev'));
    expect(content(ui.getByTestId('budget-month'))).toBe('October 2026');
    expect(content(ui.getByTestId('budget-left'))).toBe('$420.00'); // 500.00 − 80.00
    expect(content(ui.getByTestId('currency-note'))).toBe(EUR_NOTE); // EUR dining 60.00 on Oct 16
    expect(ui.queryByTestId('budget-today', { includeHiddenElements: true })).toBeNull(); // no "today" mark in a past month
    expect(ui.getByTestId('budget-next').props.accessibilityState).toMatchObject({ disabled: false });
    await press(ui.getByTestId('budget-next'));
    expect(content(ui.getByTestId('budget-month'))).toBe('November 2026');
  });

  it('editing: set $450.00 on Groceries (same command as web), then remove it; a bad amount is refused and nothing changes', async () => {
    const ui = await render(<BudgetScreen />);
    await press(ui.getByTestId('budget-cat_groceries'));
    expect(ui.getByTestId('budget-cat_groceries').props.accessibilityState).toMatchObject({ expanded: true });
    expect(ui.getByTestId('budget-input').props.value).toBe('400.00');
    await act(async () => { fireEvent.changeText(ui.getByTestId('budget-input'), '1.2.3'); });
    await press(ui.getByTestId('budget-save'));
    expect(content(ui.getByTestId('budget-error'))).toBe('Enter an amount, like 250 or 250.00.');
    expect(mockData.categories.find((c) => c.id === 'cat_groceries')!.budgetCents).toBe(40000);
    await act(async () => { fireEvent.changeText(ui.getByTestId('budget-input'), '450'); });
    await press(ui.getByTestId('budget-save'));
    expect(mockData.categories.find((c) => c.id === 'cat_groceries')!.budgetCents).toBe(45000);
    expect(ui.queryByTestId('budget-editor')).toBeNull();
    expect(content(ui.getByTestId('budget-total'))).toBe('$550.00');
    expect(content(ui.getByTestId('budget-left'))).toBe('$315.00'); // 550 − 235
    await press(ui.getByTestId('budget-cat_groceries'));
    await press(ui.getByTestId('budget-remove'));
    expect(mockData.categories.find((c) => c.id === 'cat_groceries')!.budgetCents).toBeNull();
    expect(content(ui.getByTestId('budget-total'))).toBe('$100.00');
    expect(content(ui.getByTestId('budget-spent'))).toContain('$75.00');
  });

  it('over budget: Dining $50.00 against $75.00 → "Over by $25.00", one category over', async () => {
    mockData = withBudget(mockData, 'cat_dining', 5000);
    const ui = await render(<BudgetScreen />);
    expect(content(ui.getByTestId('budget-cat_dining'))).toContain('Over by$25.00$75.00 spent of $50.00');
    expect(content(ui.getByTestId('budget-status'))).toBe('1 category is over budget');
    expect(within(ui.getByTestId('budget-cat_dining')).getByLabelText('100% of budget spent')).toBeTruthy();
  });

  it('no budgets: says so and how to set one; no bar or month mark', async () => {
    mockData = withBudget(withBudget(mockData, 'cat_groceries', null), 'cat_dining', null);
    const ui = await render(<BudgetScreen />);
    expect(content(ui.getByTestId('budget-status'))).toBe(BUDGET_UI.noBudgets);
    expect(ui.getByText(BUDGET_UI.howToMobile)).toBeTruthy();
    expect(ui.getByTestId('budget-meter').props.accessibilityLabel).toBe('No budget set');
    expect(content(ui.getByTestId('budget-total'))).toBe('$0.00');
  });

  it('dark theme renders the same figures', async () => {
    const ui = await render(<ThemeProvider preference="dark"><BudgetScreen /></ThemeProvider>);
    expect(content(ui.getByTestId('budget-left'))).toBe('$265.00');
  });
});

describe('Reports', () => {
  it('6 months to Nov 19: USD only; November so far; categories with shares; totals; matches the shared view', async () => {
    const ui = await render(<ReportsScreen />);
    const v = buildReportsView(mockData, MIXED_TODAY, 6, null);
    expect(content(ui.getByTestId('report-currency'))).toBe('Amounts in USD');
    expect(content(ui.getByTestId('currency-note'))).toBe(EUR_NOTE);
    expect(ui.getAllByRole('button').filter((b) => /^bar-/.test(b.props.testID ?? ''))).toHaveLength(6);
    expect(ui.getByTestId('bar-2026-11').props.accessibilityLabel).toBe('November 2026: income $2,000.00, spending $235.00');
    expect(ui.getAllByRole('header').map(content)).toContain('November 2026 so far');
    expect(content(ui.getByTestId('report-month'))).toContain('$2,000.00');
    expect(content(ui.getByTestId('report-net'))).toBe('+$1,765.00');
    const cats = ui.getAllByTestId('report-category').map((r) => r.props.accessibilityLabel);
    // Phase 9A (audit M2): net with what makes it up; shares are of purchases (groceries 180.00, dining 75.00 = 255.00)
    expect(cats).toEqual(['Groceries: $160.00 (purchases $180.00, refunds $20.00), 71% of purchases.', 'Dining out: $75.00, 29% of purchases.']);
    expect(cats).toEqual(v.categories.map((r) => `${r.name}: ${r.cents === 16000 ? '$160.00 (purchases $180.00, refunds $20.00)' : '$75.00'}, ${r.pct}% of purchases.`));
    expect(content(ui.getByTestId('report-reconcile'))).toBe('Purchases $255.00 − refunds $20.00 = spending $235.00');
    // total, 6 months: income 3,000.00, spending 315.00 (Oct 80 + Nov 235), net +2,685.00
    expect(content(ui.getByTestId('report-total'))).toBe('Total, 6 months+$2,685.00Income $3,000.00 · Spending $315.00');
    expect(ui.getByTestId('report-row-2026-09').props.accessibilityLabel).toBe('September 2026: nothing recorded');
  });

  it('choose October from the chart or the list: its income, spending, net and categories', async () => {
    const ui = await render(<ReportsScreen />);
    await press(ui.getByTestId('bar-2026-10'));
    expect(ui.getAllByRole('header').map(content)).toContain('October 2026');
    expect(content(ui.getByTestId('report-net'))).toBe('+$920.00'); // 1,000.00 − 80.00
    expect(ui.getAllByTestId('report-category').map((r) => r.props.accessibilityLabel)).toEqual(['Groceries: $80.00, 100% of purchases.']);
    expect(ui.getByTestId('bar-2026-10').props.accessibilityState).toEqual({ selected: true });
    await press(ui.getByTestId('report-row-2026-11'));
    expect(content(ui.getByTestId('report-net'))).toBe('+$1,765.00');
  });

  it('12 months: twelve months and a 12-month total', async () => {
    const ui = await render(<ReportsScreen />);
    await press(ui.getByText('12 months'));
    expect(ui.getAllByRole('button').filter((b) => /^bar-/.test(b.props.testID ?? ''))).toHaveLength(12);
    expect(content(ui.getByTestId('report-total'))).toContain('Total, 12 months');
    expect(ui.getByTestId('bar-2025-12')).toBeTruthy();
  });

  it('empty states: nothing recorded; only EUR activity (no USD figures, the EUR account named)', async () => {
    mockData = { ...mockData, transactions: [] };
    let ui = await render(<ReportsScreen />);
    expect(content(ui.getByTestId('report-empty'))).toContain(REPORTS_UI.empty);
    expect(ui.queryByTestId('currency-note')).toBeNull();
    expect(ui.queryByTestId('report-bars')).toBeNull();
    await press(ui.getByText('Import Statement'));
    expect(router.push).toHaveBeenCalledWith('/import');
    await ui.unmount();
    mockData = buildMixedCurrencyWorkspace();
    mockData = { ...mockData, transactions: mockData.transactions.filter((t) => t.accountId.startsWith('eur')) };
    ui = await render(<ReportsScreen />);
    expect(content(ui.getByTestId('report-empty'))).toContain('No USD activity to report');
    expect(content(ui.getByTestId('currency-note'))).toBe(EUR_NOTE);
  });

  it('dark theme renders the same figures', async () => {
    const ui = await render(<ThemeProvider preference="dark"><ReportsScreen /></ThemeProvider>);
    expect(content(ui.getByTestId('report-net'))).toBe('+$1,765.00');
  });
});

it('Phase 31: opening a budget to change it leaves the tiles in place (they used to be rebuilt, so every tile filled again)', async () => {
  const ui = await render(<BudgetScreen />);
  const tiles = () => ui.getAllByRole('button').filter((b) => /^budget-cat_/.test(b.props.testID ?? ''));
  const before = tiles();
  expect(before.length).toBeGreaterThan(1);
  await press(before[0]!);
  expect(tiles()[0]!.props.accessibilityState.expanded).toBe(true);
  tiles().forEach((t, i) => expect(t === before[i]).toBe(true));
});
