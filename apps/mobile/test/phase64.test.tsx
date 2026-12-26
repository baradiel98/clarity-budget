import { act, fireEvent, render } from '@testing-library/react-native';
import { applyOps, buildDemoWorkspace, buildHomeView, createRecurring, setOccurrenceException, type Ctx } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), setParams: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => ({}), useFocusEffect: () => undefined, usePreventRemove: () => undefined, useScrollToTop: () => undefined }));
const mockPick = jest.fn();
jest.mock('../src/platform/files', () => ({ pickTextFile: () => mockPick(), shareTextFile: jest.fn() }));
const mockToday = '2026-12-26';
let mockData: WorkspaceData, mockDemo = true;
const mockRun = jest.fn(async () => ({ ok: true }));
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: mockToday, pendingRecoveryKey: null, phase: { kind: 'ready', demo: mockDemo }, biometric: { enabled: false, label: 'Face ID' } }),
  useRun: () => mockRun,
  useStore: () => ({ store: { undo: jest.fn(), data: mockData }, demo: mockDemo }),
}));

import BudgetScreen from '../app/(tabs)/budget';
import TransactionsScreen from '../app/(tabs)/transactions';
import ExplainScreen from '../app/explain';
import ImportScreen from '../app/import';
import BackupScreen from '../app/manage/backup';
import PrivacyScreen from '../app/manage/privacy';
import { PassphraseFields } from '../src/features/Passphrase';
import { setExplain } from '../src/state/nav';
import { ToastProvider } from '../src/ui/Toast';

/** Phase 64 (owner: loose ends, and review L15 to L17) on the phone app: the real screens in Node, not a device. */
jest.setTimeout(60_000);
const NOW = Date.parse('2026-12-20T10:00:00Z');
let n = 0;
const ctx = (data: WorkspaceData): Ctx => ({ data, now: NOW, today: mockToday, newId: (p) => `${p}_p${n++}` });
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const show = (screen: React.ReactElement) => render(<ToastProvider>{screen}</ToastProvider>);
beforeEach(() => { mockDemo = true; mockPick.mockClear(); mockRun.mockClear(); mockData = buildDemoWorkspace(mockToday, NOW); });

it('a bill moved from far away: Why this number? says why the figure is lower; nobody else sees that', async () => {
  setExplain(buildHomeView(mockData, mockToday).stsExplanation);
  const before = await show(<ExplainScreen />);
  expect(before.queryByTestId('explain-notice')).toBeNull();
  await before.unmount();
  const checking = mockData.accounts.find((a) => a.spendable)!.id;
  const r = createRecurring(ctx(mockData), { name: 'Insurance', kind: 'bill', accountId: checking, categoryId: null, schedule: { freq: 'once', date: '2027-02-20' }, amount: { type: 'fixed', cents: 300_00 } });
  mockData = applyOps(mockData, r.ops);
  mockData = applyOps(mockData, setOccurrenceException(ctx(mockData), { recurringId: r.item.id, originalDate: '2027-02-20' }, 'move', { newDate: '2026-12-29' }));
  setExplain(buildHomeView(mockData, mockToday).stsExplanation);
  const ui = await show(<ExplainScreen />);
  expect(ui.getByTestId('explain-notice')).toHaveTextContent('This is $300.00 lower than earlier versions of Clarity showed. They left out Insurance (moved from Feb 20 to Dec 29) by mistake; it is counted now.');
});

it('Import Statement in the sample reads the made-up statement and finds its two duplicates; outside the sample it is not offered', async () => {
  const ui = await show(<ImportScreen />);
  await act(async () => { fireEvent.press(ui.getByTestId('import-sample-use')); });
  await wait(); await wait();
  expect(mockPick).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(ui.getByText('Review transactions')); });
  await wait(); await wait();
  expect(ui.getByText('2 possible duplicates')).toBeTruthy();
  await ui.unmount();
  mockDemo = false;
  expect((await show(<ImportScreen />)).queryByTestId('import-sample')).toBeNull();
});

it('Backup says beside each control that it is not available in the sample', async () => {
  const ui = await show(<BackupScreen />);
  expect(ui.getAllByText('Not available in sample data.')).toHaveLength(2);
  await ui.unmount();
  mockDemo = false;
  expect((await show(<BackupScreen />)).queryByText('Not available in sample data.')).toBeNull();
});

it('Transactions with nothing found: Clear all filters empties the search and brings them back', async () => {
  const ui = await show(<TransactionsScreen />);
  expect(ui.queryByTestId('tx-clear-all')).toBeNull();
  const search = ui.getByLabelText('Search transactions');
  await fireEvent.changeText(search, 'zzzz');
  await fireEvent.press(await ui.findByTestId('tx-clear-all'));
  await wait();
  expect(ui.getByLabelText('Search transactions').props.value).toBe('');
  expect(ui.queryByTestId('tx-clear-all')).toBeNull();
  expect(ui.getAllByText(/Trader Joe/).length).toBeGreaterThan(0);
});

it('Budget: a category with no budget opens filled in with what was spent, and saves nothing by itself', async () => {
  const ui = await show(<BudgetScreen />);
  await fireEvent.press(ui.getByTestId('budget-cat_health'));
  expect(ui.getByTestId('budget-input').props.value).toBe('18.99');
  expect(ui.getByTestId('budget-suggested')).toHaveTextContent('Filled in with what you spent that month. Change it if you want another amount.');
  expect(mockRun).not.toHaveBeenCalled();
});

it('a new passphrase can be shown and hidden, both fields together', async () => {
  const ui = await render(<PassphraseFields pass="river otter lantern" confirm="river" setPass={jest.fn()} setConfirm={jest.fn()} showErrors={false} />);
  const hidden = () => [ui.getByLabelText('Passphrase'), ui.getByLabelText('Confirm passphrase')].map((f) => f.props.secureTextEntry);
  expect(hidden()).toEqual([true, true]);
  await fireEvent.press(ui.getByLabelText('Show passphrase'));
  expect(hidden()).toEqual([false, false]);
  await fireEvent.press(ui.getByLabelText('Hide passphrase'));
  expect(hidden()).toEqual([true, true]);
});

it('Privacy keeps the method names under Technical details', async () => {
  const ui = await show(<PrivacyScreen />);
  expect(ui.queryByText(/AES-256|Argon2/)).toBeNull();
  await fireEvent.press(ui.getByTestId('privacy-methods'));
  expect(await ui.findByText(/AES-256-GCM/)).toBeTruthy();
});
