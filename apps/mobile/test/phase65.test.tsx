import { act, fireEvent, render } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { Alert, Share } from 'react-native';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), setParams: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => ({}), useFocusEffect: () => undefined, usePreventRemove: () => undefined, useScrollToTop: () => undefined, useNavigation: () => ({ addListener: () => () => undefined }) }));
jest.mock('../src/platform/files', () => ({ pickTextFile: jest.fn(), shareTextFile: jest.fn() }));
const mockToday = '2026-12-26';
let mockData: WorkspaceData, mockDemo = true;
const mockRun = jest.fn(async () => ({ ok: true }));
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: mockToday, pendingRecoveryKey: null, phase: { kind: 'ready', demo: mockDemo }, biometric: { available: false, enabled: false, label: 'Face ID' } }),
  useRun: () => mockRun,
  useStore: () => ({ store: { undo: jest.fn(), data: mockData, hasRecoveryKey: false, unlockedWithRecoveryKey: false }, demo: mockDemo }),
}));

import BudgetScreen from '../app/(tabs)/budget';
import AffordScreen from '../app/afford';
import SecurityScreen from '../app/manage/security';
import { CaptureView } from '../src/features/Capture';
import { RecoveryKeyView } from '../src/features/Onboarding';
import { ToastProvider } from '../src/ui/Toast';

/** Phase 65 (owner) on the phone app: a recovery key that could not be shared says so, and what is off says why. Real screens in Node, not a device. */
jest.setTimeout(60_000);
const show = (screen: React.ReactElement) => render(<ToastProvider>{screen}</ToastProvider>);
beforeEach(() => { mockDemo = true; mockData = buildDemoWorkspace(mockToday, Date.parse('2026-12-20T10:00:00Z')); });
const KEY = 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHH7';

it('the recovery key: a share sheet that cannot open says so and what to do; one that opens says nothing', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const share = jest.spyOn(Share, 'share').mockRejectedValueOnce(new Error('no sheet')).mockResolvedValueOnce({ action: 'sharedAction', activityType: undefined });
  const ui = await show(<RecoveryKeyView recoveryKey={KEY} onDone={jest.fn()} />);
  await act(async () => { fireEvent.press(ui.getByText('Save to password manager or notes')); });
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.calls[0]).toEqual(['The key was not saved', expect.stringContaining('press and hold it, then choose Copy')]);
  await act(async () => { fireEvent.press(ui.getByText('Save to password manager or notes')); });
  expect(share).toHaveBeenLastCalledWith({ message: `Clarity recovery key: ${KEY}` });
  expect(alert).toHaveBeenCalledTimes(1);
});

it('a wrong last group says so instead of leaving the button off', async () => {
  const ui = await show(<RecoveryKeyView recoveryKey={KEY} onDone={jest.fn()} />);
  const field = ui.getByLabelText(/type the last group/), wrong = /doesn’t match the last group/;
  await act(async () => { fireEvent.changeText(field, 'HH'); });
  expect(ui.queryByText(wrong)).toBeNull();
  await act(async () => { fireEvent.changeText(field, 'HHHH'); });
  expect(ui.getByText(wrong)).toBeTruthy();
  await act(async () => { fireEvent.changeText(field, 'hhh7'); });
  expect(ui.queryByText(wrong)).toBeNull();
});

it('Budget, Capture, Can I afford this? and Security say why a control is off, and stop when it works', async () => {
  const budget = await show(<BudgetScreen />);
  expect(budget.getByTestId('budget-latest')).toHaveTextContent('This is the latest month you can open.');
  await act(async () => { fireEvent.press(budget.getByTestId('budget-prev')); });
  expect(budget.queryByTestId('budget-latest')).toBeNull();
  await budget.unmount();

  const capture = await show(<CaptureView data={mockData} today={mockToday} approve={jest.fn()} onAddManually={jest.fn()} disabled />);
  expect(capture.getByTestId('capture-why')).toHaveTextContent('Type something first, or pick an example.');
  await act(async () => { fireEvent.changeText(capture.getByTestId('capture-text'), 'Spent 23.50 at Target yesterday'); });
  expect(capture.queryByTestId('capture-why')).toBeNull();
  await act(async () => { fireEvent.press(capture.getByTestId('capture-read')); });
  await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
  expect(capture.getByTestId('off-draft')).toHaveTextContent('Not available in sample data.');
  expect(capture.getByTestId('none-ready')).toHaveTextContent('Not available in sample data.');
  await capture.unmount();

  const afford = await show(<AffordScreen />);
  expect(afford.getByTestId('afford-why')).toHaveTextContent('Enter an amount to see the answer.');
  await afford.unmount();

  const security = await show(<SecurityScreen />);
  for (const id of ['off-passphrase', 'off-key']) expect(security.getByTestId(id)).toHaveTextContent('Not available in sample data.');
  await security.unmount();
  mockDemo = false;
  const real = await show(<SecurityScreen />);
  expect(real.queryByTestId('off-key')).toBeNull();
});
