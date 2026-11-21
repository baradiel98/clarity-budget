import { randomBytes } from 'node:crypto';
import { act, fireEvent, render } from '@testing-library/react-native';
import { MemoryAdapter, onboard, RECOVERY_RESET_UI, WorkspaceStore } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';
import { WrongSecretError } from '@clarity/security';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: { Error: 'error' } }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockStore: WorkspaceStore;
let mockDemo = false;
jest.mock('../src/state/session', () => ({
  useData: () => mockStore.data,
  useSession: () => ({ today: '2026-11-19', biometric: { available: false, enabled: false, label: 'Face ID' }, unlock: jest.fn(), unlockWithBiometric: jest.fn() }),
  useStore: () => ({ store: mockStore, demo: mockDemo }),
}));

import Security from '../app/manage/security';
import { LockScreen } from '../src/features/Lock';
import { ToastProvider } from '../src/ui/Toast';

/**
 * Phase 8B on mobile (component tests in Node with a real encrypted store and the noble provider the app uses; not a
 * device): Settings › Security offers "Set new passphrase" only in a session unlocked with the recovery key.
 */
jest.setTimeout(120_000);
const noble = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const NOW = 1_790_000_000_000;
const OLD = 'correct horse battery';
const NEW = 'a brand new passphrase';

async function setup() {
  const adapter = new MemoryAdapter();
  const { store, recoveryKey } = await WorkspaceStore.create(adapter, noble, OLD, { withRecoveryKey: true, now: NOW });
  await store.apply(onboard(store.ctx(NOW, '2026-11-19'), { checkingBalanceCents: 120000 }), { now: NOW });
  const data = store.data;
  store.lock();
  return { adapter, recoveryKey: recoveryKey!, data };
}
const screen = () => render(<ToastProvider><Security /></ToastProvider>);
const meta = async (adapter: MemoryAdapter) => JSON.stringify(await adapter.loadVaultMeta());
const press = async (ui: Awaited<ReturnType<typeof render>>, id: string) => { await act(async () => { fireEvent.press(ui.getByTestId(id)); }); };
const type = async (ui: Awaited<ReturnType<typeof render>>, label: string, text: string) => { await act(async () => { fireEvent.changeText(ui.getByLabelText(label), text); }); };
const fill = async (ui: Awaited<ReturnType<typeof render>>, key: string, pass: string, confirm: string) => {
  await type(ui, 'Recovery key', key);
  await type(ui, 'Passphrase', pass);
  await type(ui, 'Confirm passphrase', confirm);
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

describe('Settings › Security after a recovery-key unlock', () => {
  it('errors and cancel change nothing; the right recovery key sets the new passphrase; old fails, new and recovery key work', async () => {
    const w = await setup();
    mockStore = await WorkspaceStore.unlock(w.adapter, noble, { recoveryKey: w.recoveryKey });
    const before = await meta(w.adapter);
    const ui = await screen();
    expect(ui.getByText(RECOVERY_RESET_UI.rowHint)).toBeTruthy();
    await press(ui, 'recovery-reset-open');
    expect(ui.getByText(RECOVERY_RESET_UI.intro)).toBeTruthy();

    // missing key
    await fill(ui, '', NEW, NEW);
    await press(ui, 'recovery-reset-save'); await settle();
    expect(ui.getByText(RECOVERY_RESET_UI.keyMissing)).toBeTruthy();
    // mismatched passphrases
    await fill(ui, w.recoveryKey, NEW, NEW + ' typo');
    await press(ui, 'recovery-reset-save'); await settle();
    expect(ui.getAllByText('Passphrases do not match.').length).toBeGreaterThan(0);
    // invalid passphrase
    await fill(ui, w.recoveryKey, 'short', 'short');
    await press(ui, 'recovery-reset-save'); await settle();
    expect(ui.getAllByText('Use at least 10 characters.').length).toBeGreaterThan(0);
    expect(await meta(w.adapter)).toBe(before);
    // wrong recovery key: refused by the store, the key field is cleared
    await fill(ui, 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH', NEW, NEW);
    await press(ui, 'recovery-reset-save'); await settle();
    expect(ui.getByText('That recovery key does not match. Nothing was changed.')).toBeTruthy();
    expect(ui.getByLabelText('Recovery key').props.value).toBe('');
    expect(await meta(w.adapter)).toBe(before);
    // cancel: the form closes; reopening starts empty; nothing changed
    await act(async () => { fireEvent.press(ui.getByText('Cancel')); });
    expect(ui.queryByLabelText('Recovery key')).toBeNull();
    await press(ui, 'recovery-reset-open');
    expect(ui.getByLabelText('Recovery key').props.value).toBe('');
    expect(ui.getByLabelText('Passphrase').props.value).toBe('');
    expect(await meta(w.adapter)).toBe(before);

    // the real thing
    await fill(ui, w.recoveryKey, NEW, NEW);
    await press(ui, 'recovery-reset-save');
    // the new passphrase is wrapped with the real key derivation, which can take well over 5 seconds on a busy machine
    for (let i = 0; i < 600 && !ui.queryByText(RECOVERY_RESET_UI.success); i++) await settle();
    expect(ui.getByText(RECOVERY_RESET_UI.success)).toBeTruthy();
    expect(ui.queryByText(RECOVERY_RESET_UI.rowHint)).toBeNull(); // the recovery-only option is gone
    expect(mockStore.unlockedWithRecoveryKey).toBe(false);
    ui.unmount(); // (the success toast's timer)
    mockStore.lock();
    expect((await WorkspaceStore.unlock(w.adapter, noble, { passphrase: NEW })).data.accounts).toEqual(w.data.accounts);
    await expect(WorkspaceStore.unlock(w.adapter, noble, { passphrase: OLD })).rejects.toThrow(WrongSecretError);
    expect((await WorkspaceStore.unlock(w.adapter, noble, { recoveryKey: w.recoveryKey })).data.accounts).toEqual(w.data.accounts);
  });

  it('a session unlocked with the passphrase never shows it', async () => {
    const w = await setup();
    mockStore = await WorkspaceStore.unlock(w.adapter, noble, { passphrase: OLD });
    const ui = await screen();
    expect(ui.queryByText(RECOVERY_RESET_UI.rowHint)).toBeNull();
    expect(ui.queryByTestId('recovery-reset-open')).toBeNull();
    expect(ui.getByText('Change passphrase')).toBeTruthy(); // the usual change (needs the current passphrase) is unchanged
  });

  it('a biometric (master key) unlock never shows it', async () => {
    const w = await setup();
    const s = await WorkspaceStore.unlock(w.adapter, noble, { recoveryKey: w.recoveryKey });
    const mk = s.copyMasterKey();
    mockStore = await WorkspaceStore.unlock(w.adapter, noble, { masterKey: mk });
    const ui = await screen();
    expect(ui.queryByTestId('recovery-reset-open')).toBeNull();
  });
});

describe('lock screen', () => {
  it('the recovery-key view says a new passphrase can be set once unlocked; the passphrase view does not', async () => {
    const ui = await render(<LockScreen />);
    expect(ui.queryByTestId('recovery-reset-hint')).toBeNull();
    await act(async () => { fireEvent.press(ui.getByText('Use recovery key instead')); });
    expect(ui.getByTestId('recovery-reset-hint').props.children).toBe(RECOVERY_RESET_UI.lockHint);
  });
});
