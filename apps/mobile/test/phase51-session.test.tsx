import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { onboard, type Op, type WorkspaceStore } from '@clarity/data';

/**
 * Phase 51: the sample data can be opened from the unlock page, so real data may lie behind it. These run the real
 * session with an encrypted SQLite file and a stand-in for the phone's key storage (Node, not a device).
 */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: () => undefined }));
jest.mock('expo-sqlite', () => require('./realSqlite').sqliteReal);
jest.mock('expo-file-system', () => require('./fakeDisk'));
const mockItems = new Map<string, string>();
const mockGate: { read: Promise<void> | null; cancel: boolean } = { read: null, cancel: false };
jest.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 1,
  canUseBiometricAuthentication: () => true,
  getItemAsync: async (k: string, o?: { requireAuthentication?: boolean }) => { if (o?.requireAuthentication) { await mockGate.read; if (mockGate.cancel) throw new Error('User canceled'); } return mockItems.get(k) ?? null; },
  setItemAsync: async (k: string, v: string) => { mockItems.set(k, v); },
  deleteItemAsync: async (k: string) => { mockItems.delete(k); },
}));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: async () => true, isEnrolledAsync: async () => true, supportedAuthenticationTypesAsync: async () => [2], AuthenticationType: { FACIAL_RECOGNITION: 2 } }));
import SecurityScreen from '../app/manage/security';
import { LockScreen } from '../src/features/Lock';
import { captureStore } from '../src/state/capture';
import { SessionProvider, useSession } from '../src/state/session';
import { ToastProvider, useToast } from '../src/ui/Toast';
import { resetDisk } from './fakeDisk';
import { cleanUp } from './realSqlite';

jest.setTimeout(120_000);
const PASS = 'river otter lantern', KEY = 'clarity.masterkey.v1';
let s!: ReturnType<typeof useSession>, toast!: ReturnType<typeof useToast>;
let Security = false;
function Inner() { s = useSession(); toast = useToast(); return s.phase.kind === 'locked' ? <LockScreen /> : s.phase.kind === 'ready' && Security ? <SecurityScreen /> : null; }
const settle = (ms = 200) => act(async () => { await new Promise((q) => setTimeout(q, ms)); });
const store = () => (s.phase as { store: WorkspaceStore }).store;
const is = () => (s.phase.kind === 'ready' ? (s.phase.demo ? 'sample' : 'mine') : s.phase.kind);
const until = async (want: string) => { for (let i = 0; i < 300 && is() !== want; i++) await settle(50); expect(is()).toBe(want); };
const BALANCE = 123456;

/** Real data of the user's, then the unlock page. */
async function locked(biometric = false) {
  await render(<SessionProvider><ToastProvider><Inner /></ToastProvider></SessionProvider>);
  await settle();
  await act(async () => { await s.createVault(PASS, false); });
  const st = store();
  await act(async () => { await st.apply(onboard(st.ctx(Date.now(), s.today), { checkingBalanceCents: BALANCE }) as Op[]); if (biometric) await s.setBiometric(true); });
  await act(async () => { s.lock(); });
  await until('locked');
  return st;
}
const press = (id: string) => act(async () => { fireEvent.press(screen.getByTestId(id)); });
const mine = async () => {
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Passphrase'), PASS); });
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Unlock' })); });
  await until('mine');
  expect(store().data.accounts.map((a) => a.openingBalanceCents)).toContain(BALANCE);
};
beforeEach(() => { resetDisk(); mockItems.clear(); mockGate.read = null; mockGate.cancel = false; Security = false; });
afterEach(async () => { if (s.phase.kind === 'ready') await act(async () => { await (is() === 'sample' ? s.exitDemo() : s.wipe()); }); await settle(50); });
afterAll(cleanUp);

it('Explore sample data opens the sample from the unlock page, and leaving it or locking it leads back there; the real data opens as it was', async () => {
  await locked();
  expect(screen.getByText('Explore sample data')).toBeTruthy();
  await press('lock-demo');
  await until('sample');
  expect(store().data.accounts.map((a) => a.openingBalanceCents)).not.toContain(BALANCE);
  captureStore.set({ text: 'coffee 5' });
  await act(async () => { s.exitDemo(); });
  await until('locked');
  expect(captureStore.get().text).toBe(''); // a draft made in the sample never waits in the real data
  await press('lock-demo');
  await until('sample');
  const sample = store();
  await act(async () => { s.lock(); });
  await until('locked'); // not the starter page: there is data on this phone
  expect(sample.isLocked).toBe(true);
  await mine();
});

it('in the sample data nothing can touch the real data or its saved key', async () => {
  mockGate.cancel = true; // Face ID is asked as the page opens; the user says no
  await locked(true);
  const key = mockItems.get(KEY);
  expect(key).toBeTruthy();
  await press('lock-demo');
  await until('sample');
  await expect(s.setBiometric(true)).rejects.toThrow('Not available in the sample data. Exit the demo first.');
  await expect(s.setBiometric(false)).rejects.toThrow('Not available in the sample data.');
  await expect(s.restore('{}', { passphrase: PASS })).rejects.toThrow('Not available in the sample data.');
  await expect(s.wipe()).rejects.toThrow('Not available in the sample data.');
  expect(mockItems.get(KEY)).toBe(key);
  Security = true;
  await act(async () => { toast({ message: 'redraw' }); await store().apply([]); });
  await settle(50);
  expect(screen.queryByText('Biometric unlock')).toBeNull();
  for (const b of screen.queryAllByRole('button', { name: /passphrase|recovery key/i })) expect(b.props.accessibilityState.disabled).toBe(true);
  mockGate.cancel = false;
  await act(async () => { s.exitDemo(); });
  await until('mine'); // the real key still opens the real data
  expect(store().data.accounts.map((a) => a.openingBalanceCents)).toContain(BALANCE);
});

it('while Face ID is being asked, the sample data does not open over it', async () => {
  let done!: () => void;
  mockGate.read = new Promise((r) => { done = r; });
  await locked(true);
  await press('lock-demo');
  await settle(300);
  expect(is()).toBe('locked');
  await act(async () => { done(); });
  await until('mine');
});

it('a wrong passphrase says why and clears the field; typing takes the message away; the eye shows what was typed', async () => {
  await locked();
  const field = () => screen.getByLabelText('Passphrase');
  await act(async () => { fireEvent.changeText(field(), 'not the right one'); });
  expect(field().props.secureTextEntry).toBe(true);
  await press('lock-eye');
  expect(field().props.secureTextEntry).toBe(false);
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Unlock' })); });
  for (let i = 0; i < 300 && !screen.queryByRole('alert'); i++) await settle(50);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(field().props.value).toBe('');
  await act(async () => { fireEvent.changeText(field(), 'r'); });
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => { fireEvent.press(screen.getByText('Use recovery key instead')); });
  expect(screen.getByTestId('recovery-reset-hint')).toBeTruthy();
  expect(screen.queryByTestId('lock-demo')).toBeNull();
  await act(async () => { fireEvent.press(screen.getByText('Use passphrase instead')); });
  await mine();
});

it('a message goes with the data it was made in', async () => {
  await locked();
  await mine();
  await act(async () => { toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => undefined } }); });
  expect(screen.getByText('Transaction deleted')).toBeTruthy();
  await act(async () => { s.lock(); });
  await until('locked');
  expect(screen.queryByText('Transaction deleted')).toBeNull();
  await mine();
});
