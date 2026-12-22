import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDashboard, computeSafeToSpend } from '@clarity/engine';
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
import { takeAddPrefill } from '../src/state/nav';
import { UNUSUAL_TODAY, unusualWorkspace } from '../../../packages/insights/test/fixtures/unusual';

/**
 * Phase 6E on mobile (component tests in Node; not a simulator or a device). Hand-worked fixture values:
 * packages/insights/test/fixtures/unusual.ts.
 */
const sample = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const show = async () => { const ui = await render(<InsightsProvider><Insights /></InsightsProvider>); await settle(); return ui; };
const finding = (ui: Awaited<ReturnType<typeof show>>, title: string) => ui.getAllByTestId('unusual-insight').find((r) => within(r).queryByText(title))!;

/** Phase 28: a finding's figures, reasons and other choices are under its More. */
const more = (el: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(el); });
const moreOf = (ui: Awaited<ReturnType<typeof show>>, title: string) => more(within(finding(ui, title)).getByTestId('unusual-toggle'));

describe('Insights · unusual activity (mobile)', () => {
  beforeEach(() => { mockData = unusualWorkspace(sample()); (router.push as jest.Mock).mockClear(); });

  it('lists the findings with cautious labels, date, amount and reason; other sections stay', async () => {
    const ui = await show();
    expect(ui.getByTestId('unusual')).toBeTruthy();
    expect(ui.getAllByTestId('unusual-insight')).toHaveLength(6);
    const dup = finding(ui, 'Cinema');
    expect(within(dup).getByText('Possible duplicate')).toBeTruthy();
    const large = finding(ui, 'Corner Grocery');
    expect(within(large).getByText('Unusually large')).toBeTruthy();
    expect(within(large).getByTestId('unusual-insight-line')).toHaveTextContent('$190.00 on Sun, Nov 8, more than you usually spend here.');
    expect(within(large).queryByTestId('unusual-reason')).toBeNull();
    for (const t of ['Cinema', 'Corner Grocery', 'Furniture Hub', 'Dining', 'Daily Lunch', 'Café Paris']) await moreOf(ui, t);
    expect(within(large).getByTestId('unusual-date')).toHaveTextContent('Sun, Nov 8');
    expect(within(large).getByTestId('unusual-amount')).toHaveTextContent('$190.00');
    expect(within(large).getByTestId('unusual-reason')).toHaveTextContent('Unusually large compared with your recorded history', { exact: false });
    expect(within(ui.getByTestId('unusual')).queryAllByText(/fraud|unauthori|suspicious/i)).toHaveLength(0);
    expect(ui.getByTestId('spending')).toBeTruthy(); // Phase 6D section intact
  });

  it('the baseline and the history behind it; a transaction opens', async () => {
    const ui = await show();
    const large = finding(ui, 'Corner Grocery');
    await act(async () => { fireEvent.press(within(large).getByTestId('unusual-toggle')); });
    expect(within(large).getByTestId('unusual-baseline')).toHaveTextContent('Median of 9 earlier purchases: $64.00; their usual variation (median absolute deviation): $2.00.');
    const rows = within(large).getAllByTestId('unusual-evidence-row');
    expect(rows).toHaveLength(10);
    await act(async () => { fireEvent.press(rows[1]!); });
    expect(router.push).toHaveBeenCalledWith('/add');
    expect(takeAddPrefill()).toEqual({ editId: mockData.transactions.find((t) => t.merchant === 'Corner Grocery' && t.date === '2026-10-25')!.id });
    await act(async () => { fireEvent.press(within(large).getByTestId('unusual-open')); });
    expect(takeAddPrefill()).toEqual({ editId: mockData.transactions.find((t) => t.merchant === 'Corner Grocery' && t.date === '2026-11-08')!.id });
  });

  it('currencies stay separate: the euro finding is in euros and marked', async () => {
    const ui = await show();
    const eur = finding(ui, 'Café Paris');
    expect(within(eur).getByText('Amounts in EUR')).toBeTruthy();
    await moreOf(ui, 'Café Paris');
    expect(within(eur).getByTestId('unusual-amount')).toHaveTextContent('€150.00');
  });

  it('dismiss for this session only; nothing stored or recalculated', async () => {
    const before = JSON.stringify(mockData);
    const i = engineInput(mockData, UNUSUAL_TODAY);
    const sts = computeSafeToSpend(i).cents;
    const dash = JSON.stringify(buildDashboard(i));
    const ui = await show();
    await moreOf(ui, 'Cinema');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss: Possible duplicate, Cinema, Tue, Nov 10')); });
    expect(ui.getAllByTestId('unusual-insight')).toHaveLength(5);
    await act(async () => { fireEvent.press(ui.getByTestId('unusual-restore')); });
    expect(ui.getAllByTestId('unusual-insight')).toHaveLength(6);
    expect(JSON.stringify(mockData)).toBe(before);
    expect(computeSafeToSpend(engineInput(mockData, UNUSUAL_TODAY)).cents).toBe(sts);
    expect(JSON.stringify(buildDashboard(engineInput(mockData, UNUSUAL_TODAY)))).toBe(dash);
  });

  it('states: sample data has nothing unusual; too little history says so', async () => {
    mockData = sample();
    const ui = await show();
    expect(ui.getByTestId('unusual-none')).toHaveTextContent('Nothing unusual in your recent records');
    mockData = { ...mockData, transactions: mockData.transactions.filter((t) => t.date >= '2026-11-01') };
    await ui.rerender(<InsightsProvider key="2"><Insights /></InsightsProvider>);
    await settle();
    expect(ui.getByTestId('unusual-insufficient')).toHaveTextContent('Not enough recorded history yet');
    await more(ui.getByTestId('unusual-how'));
    expect(ui.getByTestId('unusual')).toHaveTextContent('Possible duplicates are still checked.', { exact: false });
    expect(ui.getByTestId('unusual-intro')).toHaveTextContent('This doesn’t mean anything is wrong', { exact: false });
  });
});
