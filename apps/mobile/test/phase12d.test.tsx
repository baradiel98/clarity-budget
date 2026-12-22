import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null, phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useRun: () => jest.fn(async () => ({ ok: true })),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
}));

import AddScreen from '../app/add';
import ReportsScreen from '../app/(tabs)/reports';
import { setAddPrefill } from '../src/state/nav';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 12D (owner-approved combined design) on mobile: component tests in Node, not a device.
 * Hand-checked (sample data, Fri, Nov 13, 2026): November so far $1,723.73 = Nov 1–7 $1,551.57 + Nov 8–13 $172.16;
 * October's same weeks $1,571.60 and $147.14; October by the 13th $1,718.74 → $4.99 more.
 * Whole Foods: Nov $64.12; Oct $71.20 + $72.95 = $144.15; Sep $69.50 + $74.10 = $143.60; Aug, Jul, Jun three more months.
 */
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });

describe('Reports › this month by week', () => {
  it('total, every week with October under it, and the comparison', async () => {
    const ui = await render(<ReportsScreen />);
    const card = ui.getByTestId('report-by-week');
    expect(within(card).getByTestId('report-by-week-spent')).toHaveTextContent('$1,723.73', { exact: true });
    const rows = within(card).getAllByTestId('weekly-row');
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([ // Phase 29: every week is a row, its bars and amounts together, read as one sentence
      'Nov 1–7, November $1,551.57, October $1,571.60', 'Nov 8–14, so far, November $172.16, October $147.14',
      'Nov 15–21, not started, October $184.25', 'Nov 22–28, not started, October $164.20', 'Nov 29–30, not started, October $30.00']);
    expect(rows[0]).toHaveTextContent('Nov 1–7$1,551.57$1,571.60', { exact: true });
    expect(rows[1]).toHaveTextContent('Nov 8–14so far$172.16$147.14', { exact: true });
    expect(within(card).getAllByTestId('weekly-now')).toHaveLength(2); // weeks that have not started draw no bar
    expect(within(card).getAllByTestId('weekly-was')).toHaveLength(5);
    expect(within(card).getByTestId('report-by-week-line')).toHaveTextContent('$4.99 more than October by the same day ($1,723.73 against $1,718.74).', { exact: true });
  });
});

describe('Edit transaction › merchant history', () => {
  it('Whole Foods by month, three months then the rest on request', async () => {
    const wf = mockData.transactions.find((t) => t.merchant === 'Whole Foods' && t.date === '2026-11-12')!;
    setAddPrefill({ editId: wf.id });
    const ui = await render(<ToastProvider><AddScreen /></ToastProvider>);
    const h = ui.getByTestId('merchant-history');
    expect(h).toHaveTextContent('Whole Foods, recorded · by month', { exact: false });
    let months = within(h).getAllByTestId('merchant-month');
    expect(months).toHaveLength(3);
    expect(months[0]).toHaveTextContent('November 2026 so far−$64.12Thu, Nov 12 · Visa Card−$64.12', { exact: true });
    expect(months[1]).toHaveTextContent('October 2026−$144.15Tue, Oct 27 · Visa Card−$71.20Sat, Oct 3 · Everyday Checking−$72.95', { exact: true });
    expect(months[2]).toHaveTextContent('September 2026−$143.60', { exact: false });
    await act(async () => { fireEvent.press(within(h).getByText('Show 3 earlier months')); });
    months = within(h).getAllByTestId('merchant-month');
    expect(months).toHaveLength(6);
    expect(months[5]).toHaveTextContent('June 2026−$140.15', { exact: false });
  });
  it('not shown when adding a new transaction', async () => {
    setAddPrefill(null);
    const ui = await render(<ToastProvider><AddScreen /></ToastProvider>);
    expect(ui.queryByTestId('merchant-history')).toBeNull();
  });
});
