import { act, fireEvent, render } from '@testing-library/react-native';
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

import Planning from '../app/(tabs)/planning';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';
import { openPlanning } from './openPlanning';

/**
 * Phase 25 (owner: "Shorten Planning") on mobile, component tests in Node, not a device. Hand-checked (sample, Nov 13, 2026,
 * through Dec 31): 14 listed days → 3 + 11 more; 6 paydays → 3 + 3 more; paycheck $1,860.00 × 26 / 12 = $4,030.00 a month;
 * bills 1,450.00 + 91.40 + 65.00 + 15.49 = $1,621.89 (the QA review: the $91.40 its row shows, not the usual $88.00); savings $250.00.
 */
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });
const show = () => render(<ToastProvider><Planning /></ToastProvider>);

describe('Planning starts short on phones', () => {
  it('three days, three paydays, closed lists with their totals; the lowest balance stays in view', async () => {
    const ui = await show();
    expect(ui.getAllByTestId('tl-day')).toHaveLength(3);
    expect(ui.getAllByTestId('payday-row')).toHaveLength(3);
    expect(ui.getByTestId('tl-more')).toHaveTextContent('11 more days through Dec 31', { exact: true });
    expect(ui.getByTestId('paydays-more')).toHaveTextContent('3 more paydays', { exact: true });
    expect(ui.getByTestId('plan-fold-income').props.accessibilityLabel).toBe('Income, 1 item · About $4,030.00 a month');
    expect(ui.getByTestId('plan-fold-bill').props.accessibilityLabel).toBe('Bills & subscriptions, 4 items · About $1,621.89 a month');
    expect(ui.getByTestId('plan-fold-savings').props.accessibilityLabel).toBe('Transfers & savings, 2 items · About $250.00 a month, without Card payment');
    expect(ui.queryByTestId('plan-amount-Rent')).toBeNull();
    expect(ui.getByTestId('low-point-headline')).toHaveTextContent('Lowest projected balance: $2,621.42 on Tue, Dec 1');
    expect(ui.queryByTestId('low-point-start')).toBeNull();
    expect(ui.getByTestId('timeline-scope')).toHaveTextContent('Rent $1,450.00 on Jan 1, not included', { exact: false });
  });

  it('everything opens, nothing is missing, and it closes again', async () => {
    const ui = await show();
    await openPlanning(ui);
    expect(ui.getAllByTestId('tl-day')).toHaveLength(14);
    expect(ui.getAllByTestId('payday-row')).toHaveLength(6);
    for (const n of ['Paycheck', 'Rent', 'Electricity', 'Phone', 'Streaming', 'Savings']) expect(ui.getByTestId(`plan-amount-${n}`)).toBeTruthy();
    expect(ui.getByTestId('low-point-start')).toBeTruthy();
    for (const id of ['tl-more', 'plan-fold-bill']) {
      expect(ui.getByTestId(id).props.accessibilityState.expanded).toBe(true);
      await act(async () => { fireEvent.press(ui.getByTestId(id)); });
      expect(ui.getByTestId(id).props.accessibilityState.expanded).toBe(false);
    }
    expect(ui.getAllByTestId('tl-day')).toHaveLength(3);
    expect(ui.queryByTestId('plan-amount-Rent')).toBeNull();
  });
});
