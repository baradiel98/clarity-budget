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
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => jest.fn(async () => ({ ok: true })),
}));

import BudgetScreen from '../app/(tabs)/budget';
import Transactions from '../app/(tabs)/transactions';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 13 (owner-approved combined design) on mobile, component tests in Node. Hand-checked (sample, Nov 13, 2026):
 * pace $416.00 even − $239.25 spent = $176.75 under; October by the 13th $253.25 → $14.00 less.
 */
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });

describe('Budget › this month’s pace', () => {
  it('the chart, its flag and the sentence; not for a past month', async () => {
    const ui = await render(<ToastProvider><BudgetScreen /></ToastProvider>);
    const card = ui.getByTestId('budget-pace');
    expect(within(card).getByTestId('budget-pace-chart').props.accessibilityLabel).toBe('This month’s pace: $176.75 under an even pace. $14.00 less than October by the 13th.'); // not a repeat of the summary bar's label
    await act(async () => { fireEvent(within(card).getByTestId('budget-pace-chart'), 'layout', { nativeEvent: { layout: { width: 320, height: 150 } } }); });
    expect(within(card).getByTestId('pace-flag')).toHaveTextContent('$176.75 under', { exact: true });
    expect(within(card).getByTestId('budget-pace-line')).toHaveTextContent('$176.75 under an even pace. $14.00 less than October by the 13th.', { exact: true });
    await act(async () => { fireEvent.press(ui.getByLabelText('Previous month')); });
    expect(ui.queryByTestId('budget-pace')).toBeNull();
  });
});

describe('Transactions › rows', () => {
  it('Phase 24: each row leads with its category icon, then the date and the category; the account is read out', async () => {
    const ui = await render(<ToastProvider><Transactions /></ToastProvider>);
    expect(ui.getAllByTestId('cat-circle', { includeHiddenElements: true }).length).toBe(ui.getAllByTestId('tx-row').length);
    const wf = ui.getAllByLabelText(/^Whole Foods, Groceries/)[0]!;
    expect(within(wf).getByTestId('tx-meta')).toHaveTextContent('Nov 12 · Groceries', { exact: true });
    expect(wf.props.accessibilityLabel).toBe('Whole Foods, Groceries, Thu, Nov 12, Visa Card');
  });
});
