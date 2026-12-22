import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, AppState, Text } from 'react-native';
import { addTransaction, createAccount, exportTransactionsCsv, MemoryAdapter, WorkspaceStore } from '@clarity/data';

/**
 * Phase 11D: the temporary copies behind the phone's share sheet (CSV export and encrypted backup). The share sheet and
 * the file system are stand-ins that behave as the installed expo-sharing and expo-file-system 58 sources do: the sheet
 * answers the same for saved, sent and cancelled, and on Android it can answer before the chosen app has opened the
 * file. This is not a device test.
 */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: jest.fn(), useNavigation: () => ({ addListener: () => () => undefined }), useFocusEffect: () => undefined }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => require('./fakeDisk'));
let mockSheet: (uri: string) => Promise<void>;
let mockAvailable = true;
const mockShare = jest.fn((uri: string, _o: object) => mockSheet(uri));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => mockAvailable, shareAsync: (uri: string, o: object) => mockShare(uri, o) }));
jest.mock('../src/platform/sqliteAdapter', () => ({ SQLiteAdapter: require('@clarity/data').MemoryAdapter }));
jest.mock('../src/platform/biometrics', () => ({ biometricSupport: async () => ({ available: false, label: 'Face ID' }), isBiometricEnabled: async () => false, enableBiometric: async () => undefined, disableBiometric: async () => undefined, readBiometricKey: async () => ({ ok: false, reason: 'unavailable' }) }));
jest.mock('../src/ui/Toast', () => ({ useToast: () => jest.fn() }));
let mockStore: WorkspaceStore;
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    ...jest.requireActual('../src/state/session'),
    useData: () => React.useSyncExternalStore((cb: () => void) => mockStore.subscribe(cb), () => mockStore.data),
    useStore: () => ({ store: mockStore, demo: false }),
  };
});

import Backup from '../app/manage/backup';
import { provider } from '../src/platform/crypto';
import { KEEP_SHARED_MS, removeSharedFiles, withSharedFile } from '../src/platform/sharedFiles';
import { SessionProvider, useSession } from '../src/state/session';
import { contents, disk, names, resetDisk } from './fakeDisk';

jest.setTimeout(120_000);
const HOUR = 60 * 60_000;
let clock = 0;
let alerts: { text?: string; onPress?: () => void }[] = [];
beforeAll(async () => {
  mockStore = (await WorkspaceStore.create(new MemoryAdapter('phone'), provider, 'river otter lantern', { withRecoveryKey: false, now: Date.now() })).store;
  const ctx = () => mockStore.ctx(Date.now(), '2026-11-13');
  const { ops, account } = createAccount(ctx(), { name: 'Everyday', type: 'checking', currentBalanceCents: 12345 });
  await mockStore.apply(ops);
  const r = addTransaction(ctx(), { accountId: account.id, date: '2026-11-13', kind: 'expense', amountCents: 650, merchant: 'Café Ñandú ☕ "Uno", S.A.', notes: '=1+1' } as never) as any;
  await mockStore.apply(Array.isArray(r) ? r : r.ops);
});
beforeEach(() => {
  resetDisk(); mockAvailable = true; mockShare.mockClear(); alerts = [];
  mockSheet = async () => undefined;
  clock = Date.UTC(2026, 10, 13, 12) + (clock ? 24 * HOUR : 0);
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, b) => { alerts = b as typeof alerts; });
});
afterEach(() => jest.restoreAllMocks());

const button = (ui: any) => ui.getByRole('button', { name: 'Export CSV' });
async function exportCsv(ui: any) {
  await act(async () => { fireEvent.press(button(ui)); });
  await act(async () => { alerts.find((b) => b.text === 'Export')!.onPress!(); await new Promise((r) => setImmediate(r)); });
}

describe('phone CSV export', () => {
  it('an app that opens the file only after the sheet has closed still gets all of it, exactly as exported', async () => {
    const ui = await render(<Backup />);
    await exportCsv(ui);
    const [uri, options] = mockShare.mock.calls[0]!;
    clock += HOUR - 1;
    removeSharedFiles();
    const csv = contents(uri); // the slow app reads now
    expect(csv).toBe(exportTransactionsCsv(mockStore.data));
    expect(csv).toContain('Café Ñandú ☕');
    expect(uri).toMatch(/\/clarity-transactions-\d{4}-\d\d-\d\d\.csv$/); // the name the other app sees
    expect(options).toMatchObject({ mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
  });

  it('saved, sent or cancelled: it says only what is known, never that the file was saved', async () => {
    const ui = await render(<Backup />);
    await exportCsv(ui);
    expect(ui.getByTestId('csv-result')).toHaveTextContent(/^Clarity can’t see whether clarity-transactions-.*\.csv was saved or sent, so check that you have it\./);
    expect(mockStore.data.settings.lastBackupAt).toBeNull(); // a CSV is not a backup
  });

  it('nothing is said and no second export can start while the sheet is open', async () => {
    let close!: () => void;
    mockSheet = () => new Promise((r) => { close = r; });
    const ui = await render(<Backup />);
    await exportCsv(ui);
    expect(ui.queryByTestId('csv-result')).toBeNull();
    expect(button(ui).props.accessibilityState?.disabled).toBe(true);
    await act(async () => { close(); });
    expect(ui.getByTestId('csv-result')).toBeTruthy();
    expect(button(ui).props.accessibilityState?.disabled).toBeFalsy();
  });

  it('Cancel in the warning makes no file', async () => {
    const ui = await render(<Backup />);
    await act(async () => { fireEvent.press(button(ui)); });
    expect(alerts.find((b) => b.text === 'Cancel')!.onPress).toBeUndefined();
    expect(names()).toEqual([]);
  });

  it('a sharing error, no sharing, or a full phone: a message, no copy left, and it can be tried again', async () => {
    const ui = await render(<Backup />);
    const failed = async (why: RegExp) => {
      await exportCsv(ui);
      expect(ui.getByTestId('csv-result')).toHaveTextContent(why);
      expect(names()).toEqual([]);
    };
    mockSheet = async () => { throw new Error('Another share request is being processed now.'); };
    await failed(/^The CSV file couldn’t be shared\. Try again/);
    mockShare.mockClear();
    mockAvailable = false;
    await failed(/^The CSV file couldn’t be shared\. This phone can’t share files from Clarity\.$/);
    mockAvailable = true; disk.full = true;
    await failed(/^The CSV file couldn’t be shared\. Try again/);
    expect(mockShare).not.toHaveBeenCalled(); // an incomplete file is never offered
    disk.full = false; mockSheet = async () => undefined;
    await exportCsv(ui);
    expect(ui.getByTestId('csv-result')).toHaveTextContent(/^Clarity can’t see whether/);
  });

  it('exporting again at the same moment leaves the first copy alone', async () => {
    const ui = await render(<Backup />);
    await exportCsv(ui);
    await exportCsv(ui);
    const [a, b] = mockShare.mock.calls.map((c) => c[0]);
    expect(a).not.toBe(b);
    expect(contents(a!)).toBe(contents(b!));
  });
});

describe('cleanup of shared copies', () => {
  const share = (name: string, sheet: () => Promise<unknown> = async () => undefined) => withSharedFile(name, 'x', sheet);

  it('copies don’t pile up: each one goes an hour after its sheet closed', async () => {
    expect(KEEP_SHARED_MS).toBe(HOUR);
    await share('a.csv');
    clock += HOUR / 2;
    await share('b.csv');
    clock += HOUR / 2;
    await share('c.csv');
    expect(names()).toEqual(['b.csv', 'c.csv']);
    clock += HOUR;
    removeSharedFiles();
    expect(names()).toEqual([]);
  });

  it('a sheet left open for hours keeps its file, and the hour starts when it closes', async () => {
    let close!: () => void;
    const done = share('a.csv', () => new Promise<void>((r) => { close = r; }));
    clock += 3 * HOUR;
    removeSharedFiles();
    expect(names()).toEqual(['a.csv']);
    close();
    await done;
    removeSharedFiles();
    expect(names()).toEqual(['a.csv']);
    clock += HOUR;
    removeSharedFiles();
    expect(names()).toEqual([]);
  });

  it('copies left by an earlier run (Clarity was closed while sharing) go by their own time', () => {
    const left = (at: number, name: string) => { for (const d of ['file:///cache/shared', `file:///cache/shared/${at}`]) disk.dirs.add(d); disk.files.set(`file:///cache/shared/${at}/${name}`, new Uint8Array(1)); };
    left(clock - HOUR, 'old.csv');
    left(clock - HOUR + 1, 'recent.csv');
    left(clock + 48 * HOUR, 'clock-was-set-back.csv');
    removeSharedFiles();
    expect(names()).toEqual(['recent.csv']);
  });

  it('a copy that can’t be deleted now is tried again; other cached files are never touched', async () => {
    disk.files.set('file:///cache/other.csv', new Uint8Array(1));
    await share('a.csv');
    clock += HOUR;
    disk.locked = true;
    expect(() => removeSharedFiles()).not.toThrow();
    disk.locked = false;
    removeSharedFiles();
    expect(names()).toEqual(['other.csv']);
  });

  it('the app checks when it starts (still locked or empty), on return, and each minute; Delete all data removes every copy at once', async () => {
    let change: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => { change.push(h); return { remove: () => { change = change.filter((x) => x !== h); } }; }) as any);
    let s!: ReturnType<typeof useSession>;
    const Probe = () => { s = useSession(); return <Text>{s.phase.kind}</Text>; };
    const to = (v: string) => act(async () => { for (const h of change) h(v); });
    await share('start.csv');
    clock += HOUR;
    jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      const ui = await render(<SessionProvider><Probe /></SessionProvider>);
      expect(names()).toEqual([]);
      await share('minute.csv');
      clock += HOUR;
      await act(async () => { jest.advanceTimersByTime(60_000); });
      expect(names()).toEqual([]);
      await share('return.csv');
      await to('background');
      clock += HOUR;
      expect(names()).toEqual(['return.csv']);
      await to('active');
      expect(names()).toEqual([]);
      await act(async () => { await s.createVault('river otter lantern', false); });
      await share('just-now.csv');
      await act(async () => { expect(await s.wipe()).toBe('deleted'); });
      expect(names()).toEqual([]);
      await ui.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
