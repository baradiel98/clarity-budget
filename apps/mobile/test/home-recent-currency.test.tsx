import { render } from '@testing-library/react-native';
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
  useSession: () => ({ today: '2026-11-19', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => jest.fn(async () => ({ ok: true })),
}));

import Transactions from '../app/(tabs)/transactions';
import { ToastProvider } from '../src/ui/Toast';
import { buildMixedCurrencyWorkspace } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 9P (audit L1) on mobile: a list shows each transaction's own account currency (USD base + EUR accounts, today
 * Thu, Nov 19, 2026). Phase 23: recent transactions left Home, so this is checked on Transactions, newest first. Same
 * hand-written values as packages/data/test/home-recent-currency.test.ts.
 */
it('mixed currencies in one list: € for EUR-account rows, $ for USD rows; transfers and refunds keep their signs', async () => {
  mockData = buildMixedCurrencyWorkspace();
  const texts = async () => {
    const ui = await render(<ToastProvider><Transactions /></ToastProvider>);
    const read = (n: any): string => (typeof n === 'string' ? n : (n?.children ?? []).map(read).join(''));
    const out = ui.getAllByTestId('tx-row').map(read);
    await ui.unmount();
    return out;
  };
  expect(await texts()).toEqual([
    'MarketNov 25 · GroceriesPlanned−$70.00',
    'CaféNov 15 · Dining outPending−€25.00',
    'BistroNov 14 · Dining outPending−$45.00',
    // Transactions lists both sides of a transfer, each in its own account
    'To EUR SparkontoNov 13 · Transfer−€400.00',
    'From EUR GirokontoNov 13 · Transfer+€400.00',
    'To USD SavingsNov 12 · Transfer−$500.00',
    'From USD EverydayNov 12 · Transfer+$500.00',
    'MarktNov 11 · Groceries+€50.00',
    'MarketNov 10 · Groceries+$20.00',
  ]);
});
