import { act, fireEvent, render } from '@testing-library/react-native';
import { MemoryAdapter, SchemaTooNewError, WorkspaceStore, createAccount } from '@clarity/data';

/**
 * Phase 11C: the phone's encrypted backup. Component tests in Node with the real encrypted store; the share sheet and the
 * file system are stand-ins that behave as the installed expo-sharing 58 source does. This is not a device test.
 */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: jest.fn(), useNavigation: () => ({ addListener: () => () => undefined }), useFocusEffect: () => undefined }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
const mockDisk = new Map<string, string>();
let mockFull = false;
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(dir: unknown, name?: string) { this.name = name ?? String(dir); }
    get uri() { return `file:///cache/${this.name}`; }
    get exists() { return mockDisk.has(this.name); }
    create() { if (mockDisk.has(this.name)) throw new Error('exists'); mockDisk.set(this.name, ''); }
    write(t: string) { mockDisk.set(this.name, mockFull ? t.slice(0, 10) : t); }
    async text() { return mockDisk.get(this.name)!; }
    delete() { if (!mockDisk.delete(this.name)) throw new Error('missing'); }
  }
  return { File, Paths: { cache: { list: () => [...mockDisk.keys()].map((n) => new File(null, n)) } } };
});
/** What the person does with the sheet. The real module answers the same (nothing) for all of them. */
let mockSheet: (uri: string) => Promise<void>;
let mockAvailable = true;
const mockShare = jest.fn((uri: string) => mockSheet(uri));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => mockAvailable, shareAsync: (uri: string) => mockShare(uri) }));
const mockToast = jest.fn();
jest.mock('../src/ui/Toast', () => ({ useToast: () => mockToast }));
let mockStore: WorkspaceStore;
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    useData: () => React.useSyncExternalStore((cb: () => void) => mockStore.subscribe(cb), () => mockStore.data),
    useStore: () => ({ store: mockStore, demo: false }),
    useSession: () => ({ phase: { kind: 'ready', demo: false, store: mockStore }, today: '2026-11-13' }),
  };
});

import Backup from '../app/manage/backup';
import { provider } from '../src/platform/crypto';

jest.setTimeout(120_000);
const PASS = 'river otter lantern';
const QUESTION = 'Check that you have the file';
beforeEach(async () => {
  mockDisk.clear(); mockFull = false; mockAvailable = true; mockShare.mockClear(); mockToast.mockClear();
  mockSheet = async () => undefined;
  mockStore = (await WorkspaceStore.create(new MemoryAdapter('phone'), provider, PASS, { withRecoveryKey: false, now: Date.now() })).store;
});
const last = () => mockStore.data.settings.lastBackupAt;
const press = async (ui: Awaited<ReturnType<typeof render>>, name: string) => { await act(async () => { fireEvent.press(ui.getByRole('button', { name })); }); };
/** Presses and waits until the button is usable again. */
async function save(ui: Awaited<ReturnType<typeof render>>) {
  await press(ui, 'Save encrypted backup');
  for (let i = 0; i < 400 && ui.getByRole('button', { name: 'Save encrypted backup' }).props.accessibilityState?.busy; i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  expect(ui.getByRole('button', { name: 'Save encrypted backup' }).props.accessibilityState?.busy).toBeFalsy();
}

describe('phone backup', () => {
  it('nothing is recorded while the sheet is open or when it closes; only "I have the file" records it', async () => {
    let close!: () => void;
    let during: number | null | undefined;
    mockSheet = () => new Promise((r) => { during = last(); close = r; });
    const ui = await render(<Backup />);
    await press(ui, 'Save encrypted backup');
    for (let i = 0; i < 400 && !mockShare.mock.calls.length; i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
    expect(during).toBeNull();
    expect(ui.queryByText(QUESTION)).toBeNull();
    await act(async () => { close(); await new Promise((r) => setTimeout(r, 0)); });
    expect(ui.getByText(QUESTION)).toBeTruthy();
    expect(last()).toBeNull();
    expect(ui.getByText(/No backup yet\./)).toBeTruthy();
    expect(mockDisk.size).toBe(1); // Android: the chosen app may still be reading the file
    await press(ui, 'I have the file');
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(last()).not.toBeNull();
    expect(mockToast).toHaveBeenCalledWith({ message: 'Backup recorded' });
    expect(ui.queryByText(QUESTION)).toBeNull();
    expect(mockDisk.size).toBe(0);
  });

  it('a cancelled share looks the same to the app; "It didn’t save" records nothing, says so, and it can be tried again', async () => {
    const ui = await render(<Backup />);
    await save(ui);
    await press(ui, 'It didn’t save');
    expect(last()).toBeNull();
    expect(ui.getByTestId('backup-problem')).toHaveTextContent(/^Nothing was recorded\./);
    expect(mockDisk.size).toBe(0);
    await save(ui);
    expect(mockShare).toHaveBeenCalledTimes(2);
    expect(ui.getByText(QUESTION)).toBeTruthy();
    expect(ui.queryByTestId('backup-problem')).toBeNull();
  });

  it('sharing fails, is not available, or the file can’t be written: a message, nothing recorded, no leftover copy', async () => {
    const ui = await render(<Backup />);
    const refused = async (text: RegExp) => {
      await save(ui);
      expect(ui.getByTestId('backup-problem')).toHaveTextContent(text);
      expect(ui.queryByText(QUESTION)).toBeNull();
      expect(last()).toBeNull();
      expect(mockDisk.size).toBe(0);
    };
    mockSheet = async () => { throw new Error('Another share request is being processed now.'); };
    await refused(/^The backup couldn’t be saved\. Nothing was recorded\. Try again/);
    mockShare.mockClear();
    mockAvailable = false;
    await refused(/This phone can’t share files from Clarity\.$/);
    mockAvailable = true; mockFull = true;
    await refused(/^The backup couldn’t be saved\. Nothing was recorded\./);
    expect(mockShare).not.toHaveBeenCalled(); // an incomplete file is never offered
  });

  it('a workspace that can’t be backed up says why', async () => {
    jest.spyOn(mockStore, 'makeBackupFile').mockRejectedValueOnce(new SchemaTooNewError());
    const ui = await render(<Backup />);
    await save(ui);
    expect(ui.getByTestId('backup-problem')).toHaveTextContent(new RegExp(new SchemaTooNewError().message.slice(0, 20)));
    expect(last()).toBeNull();
  });

  it('the shared file is the same encrypted format and restores with the passphrase', async () => {
    await mockStore.apply(createAccount(mockStore.ctx(Date.now(), '2026-11-13'), { name: 'Everyday', type: 'checking', currentBalanceCents: 12345 } as never).ops);
    let file = '';
    mockSheet = async (uri) => { file = mockDisk.get(uri.split('/').pop()!)!; };
    const ui = await render(<Backup />);
    await save(ui);
    expect(file).not.toContain('Everyday');
    expect(JSON.parse(file)).toMatchObject({ appPlatform: 'ios' });
    const back = await WorkspaceStore.restoreBackup(new MemoryAdapter('other'), provider, file, { passphrase: PASS });
    expect(back.data.accounts).toEqual(mockStore.data.accounts);
  });
});
