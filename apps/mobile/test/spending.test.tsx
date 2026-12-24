import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { budgetSummary, buildDashboard, computeSafeToSpend } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() }, demo: true }), // demo mode: session-only insight state (Phase 6F keeps it)
}));

import { router } from 'expo-router';
import Insights from '../app/insights';
import { InsightsProvider } from '../src/state/insights';
import { takeTx } from '../src/state/nav';
import { SPENDING_TODAY, spendingWorkspace } from '../../../packages/insights/test/fixtures/spending';

/**
 * Phase 6D on mobile (component tests in Node; not a simulator or a device). Hand-worked fixture values:
 * packages/insights/test/fixtures/spending.ts.
 */
const sample = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const show = async () => { const ui = await render(<InsightsProvider><Insights /></InsightsProvider>); await settle(); return ui; };
const change = (ui: Awaited<ReturnType<typeof show>>, title: string) => ui.getAllByTestId('spending-insight').find((r) => within(r).queryByText(title))!;

/** Phase 28: a finding's figures, reasons and other choices are under its More. */
const more = (el: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(el); });
const moreOf = (ui: Awaited<ReturnType<typeof show>>, title: string) => more(within(change(ui, title)).getByTestId('spending-toggle'));

describe('Insights · spending changes (mobile)', () => {
  beforeEach(() => { mockData = spendingWorkspace(sample()); (router.push as jest.Mock).mockClear(); });

  it('lists the changes with period, recorded amount, median and change; repeated payments stay on the screen', async () => {
    const ui = await show();
    expect(ui.getByTestId('spending')).toBeTruthy();
    const cards = ui.getAllByTestId('spending-insight');
    expect(cards).toHaveLength(6);
    const all = change(ui, 'All recorded spending');
    expect(within(all).getByTestId('spending-insight-line')).toHaveTextContent('$730.00 in October 2026, $230.00 more than your usual $500.00.');
    expect(within(all).queryByTestId('spending-median')).toBeNull();
    await moreOf(ui, 'All recorded spending');
    await moreOf(ui, 'Groceries');
    expect(within(all).getByTestId('spending-period')).toHaveTextContent('October 2026');
    expect(within(all).getByTestId('spending-amount')).toHaveTextContent('$730.00');
    expect(within(all).getByTestId('spending-median')).toHaveTextContent('$500.00');
    expect(within(all).getByTestId('spending-change')).toHaveTextContent('+$230.00 (+46%)');
    expect(within(all).getByText('More than usual')).toBeTruthy();
    expect(within(change(ui, 'Groceries')).getByTestId('spending-change')).toHaveTextContent('+$100.00 (+25%)');
    // the repeated-payment section is still there with its own cards (Bistro and Bäckerei repeat monthly in this fixture)
    expect(ui.getAllByTestId('insight').length).toBeGreaterThan(0);
  });

  it('the euro change is in euros and marked; dollars and euros are never mixed', async () => {
    const ui = await show();
    const eur = change(ui, 'All recorded spending in EUR');
    expect(within(eur).getByText('Amounts in EUR')).toBeTruthy();
    await moreOf(ui, 'All recorded spending in EUR');
    expect(within(eur).getByTestId('spending-change')).toHaveTextContent('+€200.00 (+200%)');
    expect(within(eur).queryByText(/\$/)).toBeNull();
  });

  it('the months compared and the transactions behind it; a transaction opens', async () => {
    const ui = await show();
    const g = change(ui, 'Groceries');
    await act(async () => { fireEvent.press(within(g).getByTestId('spending-toggle')); });
    const ev = within(g).getByTestId('spending-evidence');
    expect(ev).toHaveTextContent('Jul 2026: $400.00Aug 2026: $400.00Sep 2026: $400.00', { exact: false });
    expect(ev).toHaveTextContent('Accounts compared: Checking and Visa.', { exact: false });
    const rows = within(g).getAllByTestId('spending-evidence-row');
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
      'Open transaction: Market refund, Oct 22, +$60.00', 'Open transaction: Market, Oct 20, −$260.00', 'Open transaction: Costco, Oct 12, −$100.00', 'Open transaction: Market, Oct 5, −$200.00',
    ]);
    await act(async () => { fireEvent.press(rows[2]!); });
    expect(router.push).toHaveBeenCalledWith('/transaction'); // Phase 51: its page to read; Edit is on it
    expect(takeTx()).toBe(mockData.transactions.find((t) => t.merchant === 'Costco')!.id);
  });

  it('dismiss for this session only; nothing stored or recalculated', async () => {
    const before = JSON.stringify(mockData);
    const i = engineInput(mockData, SPENDING_TODAY);
    const sts = computeSafeToSpend(i).cents;
    const dash = JSON.stringify(buildDashboard(i));
    const budget = JSON.stringify(budgetSummary(mockData.categories, mockData.transactions, '2026-10-01', '2026-10-31'));
    const ui = await show();
    await moreOf(ui, 'Costco');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss spending change: Costco, October 2026')); });
    expect(ui.getAllByTestId('spending-insight')).toHaveLength(5);
    expect(ui.getByTestId('spending-restore')).toHaveTextContent('Show 1 dismissed');
    await act(async () => { fireEvent.press(ui.getByTestId('spending-restore')); });
    expect(ui.getAllByTestId('spending-insight')).toHaveLength(6);
    expect(JSON.stringify(mockData)).toBe(before);
    expect(computeSafeToSpend(engineInput(mockData, SPENDING_TODAY)).cents).toBe(sts);
    expect(JSON.stringify(buildDashboard(engineInput(mockData, SPENDING_TODAY)))).toBe(dash);
    expect(JSON.stringify(budgetSummary(mockData.categories, mockData.transactions, '2026-10-01', '2026-10-31'))).toBe(budget);
  });

  it('sample data: compared, no large change (what was compared is listed)', async () => {
    mockData = sample();
    const ui = await show();
    expect(ui.getByTestId('spending-none')).toHaveTextContent('No large changes in recorded spending');
    await more(ui.getByTestId('spending-how'));
    expect(ui.getByTestId('spending-checked')).toHaveTextContent('October 2026 compared with 3 earlier months with recorded transactions (Jul 2026, Aug 2026 and Sep 2026). Accounts compared: Everyday Checking.', { exact: false });
    expect(ui.getByTestId('spending-checked')).toHaveTextContent('Only increases are reported: Visa Card also has recorded spending in October 2026', { exact: false });
  });

  it('too little history: says so, and doesn\'t claim anything', async () => {
    mockData = { ...mockData, transactions: mockData.transactions.filter((t) => t.date >= '2026-09-02') };
    const ui = await show();
    expect(ui.getByTestId('spending-insufficient')).toBeTruthy();
    await more(ui.getByTestId('spending-how'));
    expect(ui.getByTestId('spending-checked')).toHaveTextContent('The account with the most has 1 so far. A month with no records is skipped, never counted as $0.', { exact: false });
    expect(ui.queryAllByTestId('spending-insight')).toHaveLength(0);
  });
});
