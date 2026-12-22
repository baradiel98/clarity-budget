import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDailyLedger, buildDashboard, computeSafeToSpend } from '@clarity/engine';
import { formatCents, type RecurringItem, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
let mockToday = '2026-11-13';
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: mockToday, pendingRecoveryKey: null }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import { router } from 'expo-router';
import Planning from '../app/(tabs)/planning';
import { takeExplain } from '../src/state/nav';
import { insightsWorkspace } from '../../../packages/insights/test/fixtures/workspace';
import { openPlanning } from './openPlanning';

/**
 * Phase 6C on mobile (component tests in Node; not a simulator or a device). Hand-worked sample figures: see
 * packages/insights/test/lowPoint.test.ts (lowest $2,621.42 on Tue, Dec 1; −$1,094.98 on Sun, Jan 10, 2027).
 */
const pick = (name: string) => jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((opts, cb) => cb(opts.options.indexOf(name)));

describe('Planning · what leads to the lowest point (mobile)', () => {
  beforeEach(() => { mockToday = '2026-11-13'; mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13)); (router.push as jest.Mock).mockClear(); });

  it('all spendable cash: the ledger\'s low and its items in date order; a date opens Day details; nothing changes', async () => {
    const before = JSON.stringify(mockData);
    const sts = computeSafeToSpend(engineInput(mockData, mockToday)).cents;
    const dash = JSON.stringify(buildDashboard(engineInput(mockData, mockToday)));
    const ui = await render(<Planning />);
    await openPlanning(ui);
    const p = ui.getByTestId('low-point');
    expect(within(p).getByTestId('low-point-headline')).toHaveTextContent('Lowest projected balance: $2,621.42 on Tue, Dec 1');
    expect(within(p).getByTestId('low-point-start')).toHaveTextContent('Start of today: $2,871.23 · 6 items through Tue, Dec 1');
    expect(within(p).getAllByTestId('low-point-largest')[0]).toHaveTextContent('Rent, −\u2060$1,450.00 on Tue, Dec 1', { exact: false });
    expect(within(p).queryByTestId('low-point-items')).toBeNull(); // collapsed until asked
    await act(async () => { fireEvent.press(within(p).getByTestId('low-point-toggle')); });
    const items = within(p).getAllByTestId('low-point-item');
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent('Electricity', { exact: false });
    expect(within(items[0]!).getByText('Estimated')).toBeTruthy();
    expect(items[5]).toHaveTextContent('Rent', { exact: false });
    expect(items[5]).toHaveTextContent('Balance after $2,621.42', { exact: false });
    expect(items[5]).toHaveTextContent('Scheduled item, due Tue, Dec 1', { exact: false });
    await act(async () => { fireEvent.press(within(p).getByLabelText('Day details: Tue, Dec 1, All spendable cash')); });
    expect(router.push).toHaveBeenCalledWith('/explain');
    expect(takeExplain()!.lines.find((l) => l.kind === 'result')!.cents).toBe(262142);
    expect(JSON.stringify(mockData)).toBe(before);
    expect(computeSafeToSpend(engineInput(mockData, mockToday)).cents).toBe(sts);
    expect(JSON.stringify(buildDashboard(engineInput(mockData, mockToday)))).toBe(dash);
  });

  it('a shortfall (Sun, Jan 10, 2027) is shown as below zero', async () => {
    mockToday = '2027-01-10';
    const ui = await render(<Planning />);
    expect(ui.getByTestId('low-point-headline')).toHaveTextContent('Projected to be $1,094.98 below zero on Sun, Jan 10');
    expect(ui.getByTestId('low-point-fold').props.accessibilityState.expanded).toBe(true); // Phase 25: open at once
    expect(ui.getAllByTestId('low-point-largest').length).toBeGreaterThan(0);
  });

  it('one account follows the scope; a card has nothing to explain', async () => {
    const sheet = pick('Everyday Checking');
    const ui = await render(<Planning />);
    await openPlanning(ui);
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    const chk = mockData.accounts.find((a) => a.name === 'Everyday Checking')!;
    const ledger = buildDailyLedger(engineInput(mockData, mockToday), { kind: 'account', accountId: chk.id });
    const min = Math.min(...ledger.days.map((d) => d.lowCents));
    expect(ui.getByTestId('low-point')).toHaveTextContent('Everyday Checking', { exact: false });
    expect(ui.getByTestId('low-point-headline')).toHaveTextContent(formatCents(min, 'USD'), { exact: false });
    sheet.mockRestore();
    const s2 = pick('Visa Card');
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    expect(ui.getByTestId('low-point-empty')).toHaveTextContent('A card shows what is owed, not money you have', { exact: false });
    s2.mockRestore();
  });

  it('a euro account is explained in euros only', async () => {
    const d = insightsWorkspace();
    const eur = d.accounts.find((a) => a.currency === 'EUR')!;
    const bill: RecurringItem = { ...d.recurring.find((r) => r.name === 'Phone')!, id: 'rec_eur_bill', name: 'Hausverwaltung', accountId: eur.id, categoryId: null, schedule: { freq: 'once', date: '2026-11-20' }, amount: { type: 'fixed', cents: 30000 } };
    mockData = { ...d, accounts: d.accounts.map((a) => (a.id === eur.id ? { ...a, spendable: true } : a)), recurring: [...d.recurring, bill] };
    const sheet = pick('Euro Account');
    const ui = await render(<Planning />);
    await openPlanning(ui);
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    const p = ui.getByTestId('low-point');
    expect(p).toHaveTextContent('Euro Account', { exact: false });
    expect(within(p).getByTestId('low-point-headline')).toHaveTextContent('€', { exact: false });
    expect(within(p).getAllByTestId('low-point-largest')[0]).toHaveTextContent('Hausverwaltung, −\u2060€300.00', { exact: false });
    expect(within(p).queryByText(/\$/)).toBeNull();
    sheet.mockRestore();
  });

  it('nothing scheduled: an honest empty state', async () => {
    const chk = mockData.accounts.find((a) => a.name === 'Everyday Checking')!;
    mockData = { ...mockData, accounts: [chk], transactions: [], recurring: [], exceptions: [] };
    const ui = await render(<Planning />);
    await openPlanning(ui);
    expect(ui.getByTestId('low-point-empty')).toHaveTextContent('Nothing is scheduled through', { exact: false });
    expect(ui.queryByTestId('low-point-headline')).toBeNull();
  });
});
