import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, Text } from 'react-native';
import { addTransaction, createRecurring, deleteTransaction, MemoryAdapter, onboard, updateTransaction, WorkspaceStore, type Ctx, type Op, type TxInput } from '@clarity/data';

/** Phase 13A: the four defects of the 12C audit on the phone: a saved key that can't be removed, restore, and forms under newer data. */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: () => undefined }));
jest.mock('expo-sqlite', () => require('./realSqlite').sqliteReal);
jest.mock('expo-file-system', () => require('./fakeDisk'));
const mockToast = jest.fn();
jest.mock('../src/ui/Toast', () => ({ useToast: () => mockToast }));
const mockItems = new Map<string, string>();
const mockCtl = { failDelete: false };
jest.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 1,
  canUseBiometricAuthentication: () => true,
  getItemAsync: async (k: string) => mockItems.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockItems.set(k, v); },
  deleteItemAsync: async (k: string) => { if (mockCtl.failDelete) throw new Error('KeyChainException'); mockItems.delete(k); },
}));
jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: async () => true, isEnrolledAsync: async () => true, supportedAuthenticationTypesAsync: async () => [2], AuthenticationType: { FACIAL_RECOGNITION: 2 } }));
import AddScreen from '../app/add';
import RecurringForm, { setRecurringEdit } from '../app/recurring';
import SecurityScreen from '../app/manage/security';
import { confirmWipe } from '../src/features/Lock';
import { provider } from '../src/platform/crypto';
import { SQLiteAdapter } from '../src/platform/sqliteAdapter';
import { setAddPrefill } from '../src/state/nav';
import { SessionProvider, useSession } from '../src/state/session';
import { resetDisk } from './fakeDisk';
import { cleanUp } from './realSqlite';

jest.setTimeout(120_000);
const PASS = 'river otter lantern';
const OTHER = 'copper meadow violin';
const KEY = 'clarity.masterkey.v1';
const NOW = Date.now();
const TODAY = new Date(NOW).toISOString().slice(0, 10);
let s!: ReturnType<typeof useSession>;
let show: null | (() => React.JSX.Element) = null;
let alerts: any[] = [];
function App() { s = useSession(); const Screen = show; return Screen && s.phase.kind === 'ready' ? <Screen /> : <Text>{s.phase.kind}</Text>; }
const settle = () => act(async () => { await new Promise((q) => setTimeout(q, 200)); });
const start = async () => { const ui = await render(<SessionProvider><App /></SessionProvider>); await settle(); await act(async () => { await s.createVault(PASS, false); }); return ui; };
const store = () => (s.phase as { store: WorkspaceStore }).store;
beforeEach(() => { resetDisk(); mockItems.clear(); mockCtl.failDelete = false; mockToast.mockClear(); show = null; alerts = []; jest.spyOn(Alert, 'alert').mockImplementation((...a: any[]) => { alerts.push(a); }); });
afterEach(async () => { mockCtl.failDelete = false; if (s.phase.kind === 'ready') await act(async () => { await s.wipe(); }); jest.restoreAllMocks(); });
afterAll(cleanUp);

it('Delete all data says when the phone kept the biometric key, and removes it at the next start', async () => {
  const ui = await start();
  await act(async () => { await s.setBiometric(true); });
  mockCtl.failDelete = true;
  confirmWipe(s.wipe);
  await act(async () => { alerts[0][2].find((b: any) => b.style === 'destructive').onPress(); });
  await settle();
  expect(s.phase.kind).toBe('welcome');
  expect(alerts[1][0]).toBe('Deleted, except for the biometric key');
  expect(mockItems.has(KEY)).toBe(true);
  await ui.unmount();
  mockCtl.failDelete = false;
  await render(<SessionProvider><App /></SessionProvider>);
  await settle();
  expect([...mockItems.keys()]).toEqual([]);
});

it('turning biometric unlock off stays on, and says so, when the phone keeps the key', async () => {
  await start();
  await act(async () => { await s.setBiometric(true); });
  mockCtl.failDelete = true;
  show = SecurityScreen;
  await act(async () => { store().apply(onboard(store().ctx(NOW, TODAY), { checkingBalanceCents: 1000 }) as Op[]); });
  await act(async () => { await s.setBiometric(true); }); // redraw with the screen
  await act(async () => { fireEvent(screen.getByLabelText('Unlock with Face ID'), 'valueChange', false); });
  await settle();
  expect(mockToast.mock.calls.at(-1)![0].message).toContain('Could not turn off Face ID');
  expect(s.biometric.enabled).toBe(true);
  mockCtl.failDelete = false;
  await act(async () => { expect(await s.setBiometric(false)).toBe(true); });
  expect(s.biometric.enabled).toBe(false);
  expect(mockItems.has(KEY)).toBe(false);
});

it('a restore is one step, and an old biometric key left behind is never offered and goes later', async () => {
  const o = (await WorkspaceStore.create(new MemoryAdapter(), provider, OTHER, { withRecoveryKey: false, now: NOW })).store;
  await o.apply(onboard(o.ctx(NOW, TODAY), { checkingBalanceCents: 777 }) as Op[]);
  const { text } = await o.makeBackupFile('ios', NOW);
  const ui = await start();
  await act(async () => { await s.setBiometric(true); });
  const spy = jest.spyOn(SQLiteAdapter.prototype, 'writeRowsIfRevision').mockRejectedValue(new Error('disk I/O error'));
  mockCtl.failDelete = true;
  let clean: unknown;
  await act(async () => { clean = await s.restore(text, { passphrase: OTHER }); });
  spy.mockRestore();
  expect(clean).toBe(false);
  expect(store().data.accounts[0]!.openingBalanceCents).toBe(777);
  expect(s.biometric.enabled).toBe(false);
  await ui.unmount();
  mockCtl.failDelete = false;
  await render(<SessionProvider><App /></SessionProvider>);
  await settle();
  expect(s.phase.kind).toBe('locked');
  expect(s.biometric.enabled).toBe(false);
  expect([...mockItems.keys()]).toEqual([]);
  await act(async () => { await s.unlock({ passphrase: OTHER }); });
});

describe('forms under newer data', () => {
  const elsewhere = async (fn: (c: Ctx) => Op[] | { ops: Op[] }) => {
    const b = await WorkspaceStore.unlock(new SQLiteAdapter(), provider, { passphrase: PASS });
    const r = fn(b.ctx(NOW, TODAY));
    await b.apply(Array.isArray(r) ? r : r.ops);
  };
  const begin = async () => {
    await start();
    await act(async () => { await store().apply(onboard(store().ctx(NOW, TODAY), { checkingBalanceCents: 100_000 }) as Op[]); });
    const input: TxInput = { kind: 'expense', accountId: store().data.accounts[0]!.id, amountCents: 650, date: TODAY, merchant: 'Shop', categoryId: 'cat_groceries', status: 'confirmed' };
    await act(async () => { const r = addTransaction(store().ctx(NOW, TODAY), input) as any; await store().apply(Array.isArray(r) ? r : r.ops); });
    const id = store().data.transactions.find((t) => t.merchant === 'Shop')!.id;
    return { input, id };
  };
  const open = async (screenFn: () => React.JSX.Element) => { show = screenFn; await act(async () => { s.finishIntro(); await s.setBiometric(true); }); };
  const press = async (name: string) => { await act(async () => { fireEvent.press(screen.getByRole('button', { name })); }); await settle(); };

  it('Save after a refusal keeps the amount changed elsewhere', async () => {
    const { input, id } = await begin();
    setAddPrefill({ editId: id });
    await open(AddScreen);
    await act(async () => { fireEvent.changeText(screen.getByLabelText('Merchant'), 'Shop renamed'); });
    await elsewhere((c) => updateTransaction(c, id, { ...input, amountCents: 9900 }));
    await press('Save');
    expect(screen.getByTestId('form-changes')).toHaveTextContent(/Now up to date here: Amount/);
    await press('Save');
    const t = store().data.transactions.find((x) => x.id === id)!;
    expect([t.amountCents, t.merchant]).toEqual([-9900, 'Shop renamed']);
  });

  it('a transaction deleted elsewhere is not added again', async () => {
    const { id } = await begin();
    setAddPrefill({ editId: id });
    await open(AddScreen);
    await elsewhere((c) => deleteTransaction(c, id));
    await press('Save');
    expect(screen.getByTestId('edit-gone')).toBeTruthy();
    expect(store().data.transactions.some((x) => x.merchant === 'Shop')).toBe(false);
  });

  it('saving a scheduled item keeps the end date this form does not show', async () => {
    await begin();
    const accountId = store().data.accounts[0]!.id;
    await act(async () => { const r = createRecurring(store().ctx(NOW, TODAY), { name: 'Gym', kind: 'bill', accountId, categoryId: 'cat_groceries', schedule: { freq: 'monthly', interval: 1, day: 15, anchor: TODAY }, amount: { type: 'fixed', cents: 3000 }, weekendRule: 'none', endDate: '2099-01-01' }); await store().apply(Array.isArray(r) ? r : r.ops); });
    setRecurringEdit({ item: store().data.recurring.find((r) => r.name === 'Gym')!, kind: 'bill' });
    await open(RecurringForm);
    await act(async () => { fireEvent.changeText(screen.getByLabelText('Name'), 'Gym plus'); });
    await act(async () => { fireEvent.press(screen.getByTestId('recurring-save')); });
    await settle();
    expect(store().data.recurring.find((r) => r.name === 'Gym plus')!.endDate).toBe('2099-01-01');
  });
});
