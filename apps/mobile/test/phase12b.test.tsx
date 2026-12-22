import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, Text } from 'react-native';
import { addPerson, addTransaction, onboard, StaleDataError, updateSettings, WorkspaceStore, type Ctx, type Op } from '@clarity/data';

/**
 * Phase 12B on the phone: overlapping changes through the app's own session, `useRun`, Preferences screen and
 * SQLiteAdapter on a real SQLite engine (realSqlite.ts), and the copies left behind by exports. Overlaps are made by
 * holding a transaction just before it commits, never by waiting. Component tests in Node: not a simulator or a device.
 */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockPrevent: { on: boolean; cb: (o: { repeat: () => void }) => void } | null = null;
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: (on: boolean, cb: any) => { mockPrevent = { on, cb }; } }));
jest.mock('expo-sqlite', () => require('./realSqlite').sqliteReal);
jest.mock('expo-file-system', () => require('./fakeDisk'));
const mockToast = jest.fn();
jest.mock('../src/ui/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/platform/biometrics', () => ({ biometricSupport: async () => ({ available: false, label: 'Face ID' }), isBiometricEnabled: async () => false, enableBiometric: async () => undefined, disableBiometric: async () => undefined, readBiometricKey: async () => ({ ok: false, reason: 'unavailable' }) }));

import Preferences from '../app/manage/preferences';
import { confirmWipe } from '../src/features/Lock';
import { provider } from '../src/platform/crypto';
import { KEEP_SHARED_MS, removeAllCopies, removeSharedFiles, withSharedFile } from '../src/platform/sharedFiles';
import { SQLiteAdapter } from '../src/platform/sqliteAdapter';
import { useSave, useUndo } from '../src/state/changes';
import { SessionProvider, useSession } from '../src/state/session';
import { useLeaveGuard } from '../src/ui/useLeaveGuard';
import { disk, names, resetDisk } from './fakeDisk';
import { cleanUp, control } from './realSqlite';

jest.setTimeout(120_000);
const PASS = 'river otter lantern';
const NOW = Date.UTC(2026, 10, 22, 12);
const TODAY = '2026-11-22';
let s!: ReturnType<typeof useSession>;
let save!: ReturnType<typeof useSave>;
let undoLast!: ReturnType<typeof useUndo>;
function Inner() { save = useSave(); undoLast = useUndo(); return <Preferences />; }
function App() { s = useSession(); return s.phase.kind === 'ready' ? <Inner /> : <Text>{s.phase.kind}</Text>; }
const store = () => { if (s.phase.kind !== 'ready') throw new Error(s.phase.kind); return s.phase.store; };
/** What is on the disk, read with a connection and a key of its own. */
const saved = async () => (await WorkspaceStore.unlock(new SQLiteAdapter(), provider, { passphrase: PASS })).data;
const makes = (x: WorkspaceStore, fn: (c: Ctx) => Op[] | { ops: Op[] }) => x.apply(() => { const r = fn(x.ctx(NOW, TODAY)); return Array.isArray(r) ? r : r.ops; });
/** The next transaction stops just before it commits. */
function holdCommit() {
  let release!: () => void;
  let reached!: () => void;
  const at = new Promise<void>((r) => { reached = r; });
  const open = new Promise<void>((r) => { release = r; });
  control.beforeCommit = async () => { reached(); await open; };
  return { at, release };
}
let alerts: { title: string; text?: string | null; buttons?: { text?: string; onPress?: () => void }[] }[] = [];
async function start(transactions = 0) {
  const ui = await render(<SessionProvider><App /></SessionProvider>);
  await act(async () => { await s.createVault(PASS, false); });
  await act(async () => { await makes(store(), (c) => onboard(c, { checkingBalanceCents: 120_000 })); });
  if (transactions) {
    const t = store().ctx(NOW, TODAY);
    const { ops } = addTransaction(t, { kind: 'expense', accountId: t.data.accounts[0]!.id, amountCents: 100, date: TODAY, merchant: 'Shop' } as never) as unknown as { ops: Op[] };
    const one = ops.find((o) => o.table === 'transactions') as Extract<Op, { t: 'put'; table: 'transactions' }>;
    const many = Array.from({ length: transactions }, (_, i) => ({ ...one, value: { ...one.value, id: `t${i}` } }));
    await act(async () => { await store().apply(many as Op[]); });
  }
  return ui;
}
beforeEach(() => {
  resetDisk(); mockToast.mockClear(); alerts = []; control.beforeCommit = null; control.noDelete = false;
  jest.spyOn(Alert, 'alert').mockImplementation((title, text, buttons) => { alerts.push({ title: title ?? '', text, buttons: buttons as never }); });
});
afterEach(async () => {
  disk.locked = false; control.noDelete = false;
  if (s?.phase.kind === 'ready') await act(async () => { await s.wipe(); });
  jest.restoreAllMocks();
});
afterAll(cleanUp);

describe('overlapping changes on the phone', () => {
  it.each([20, 3000])('the reserve, then the appearance while it is still being saved: both are on the disk (%i transactions)', async (n) => {
    const ui = await start(n);
    const g = holdCommit();
    const input = ui.getByDisplayValue('0.00');
    await act(async () => { fireEvent.changeText(input, '500'); });
    await act(async () => { fireEvent(input, 'endEditing'); await g.at; });
    await act(async () => { fireEvent.press(ui.getByRole('radio', { name: 'Dark' })); });
    await act(async () => { g.release(); await store().whenSettled(); });
    expect(store().data.settings).toMatchObject({ minReserveCents: 50_000, theme: 'dark' });
    expect((await saved()).settings).toMatchObject({ minReserveCents: 50_000, theme: 'dark' });
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('another session saved first: the change is refused, what was typed stays with the reason, and pressing again saves both', async () => {
    const ui = await start();
    const other = await WorkspaceStore.unlock(new SQLiteAdapter(), provider, { passphrase: PASS });
    await makes(other, (c) => updateSettings(c, { theme: 'dark' }));
    const input = ui.getByDisplayValue('0.00');
    await act(async () => { fireEvent.changeText(input, '500'); });
    await act(async () => { fireEvent(input, 'endEditing'); await store().whenSettled(); });
    expect((await saved()).settings).toMatchObject({ minReserveCents: 0, theme: 'dark' });
    expect(ui.getByDisplayValue('500')).toBeTruthy();
    expect(ui.getByText(/was not saved/)).toBeTruthy();
    await act(async () => { fireEvent(input, 'endEditing'); await store().whenSettled(); });
    expect((await saved()).settings).toMatchObject({ minReserveCents: 50_000, theme: 'dark' });
    expect(ui.queryByText(/was not saved/)).toBeNull();
  });

  it('two sessions on the same disk save together: exactly one is saved and the other is refused', async () => {
    await start();
    const other = await WorkspaceStore.unlock(new SQLiteAdapter(), provider, { passphrase: PASS });
    const results = await act(async () => Promise.allSettled([
      makes(store(), (c) => updateSettings(c, { minReserveCents: 70_000 })),
      makes(other, (c) => updateSettings(c, { theme: 'dark' })),
    ])) as unknown as PromiseSettledResult<void>[];
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const { settings } = await saved();
    expect(settings.minReserveCents === 70_000).toBe(results[0]!.status === 'fulfilled');
    expect(settings.theme === 'dark').toBe(results[1]!.status === 'fulfilled');
  });

  it('a button that saves at once says so when the change is refused', async () => {
    await start();
    const other = await WorkspaceStore.unlock(new SQLiteAdapter(), provider, { passphrase: PASS });
    await makes(other, (c) => updateSettings(c, { minReserveCents: 70_000 }));
    await act(async () => { await save((c) => updateSettings(c, { theme: 'dark' })); });
    expect(mockToast).toHaveBeenCalledWith({ message: new StaleDataError().message });
    expect((await saved()).settings).toMatchObject({ minReserveCents: 70_000, theme: 'system' });
  });

  it('Undo keeps a later change being saved, belongs to its own change, and says when it is too late', async () => {
    await start();
    await act(async () => { await save((c) => addPerson(c, 'Ana'), { undoLabel: 'Ana' }); });
    const undoAna = undoLast();
    const g = holdCommit();
    await act(async () => { void save((c) => updateSettings(c, { minReserveCents: 50_000 })); await g.at; undoAna(); g.release(); await store().whenSettled(); });
    expect((await saved()).people).toEqual([]);
    expect((await saved()).settings.minReserveCents).toBe(50_000);

    await act(async () => { await save((c) => addPerson(c, 'Luis'), { undoLabel: 'Luis' }); });
    await act(async () => { undoAna(); await store().whenSettled(); }); // the old button, pressed again
    expect((await saved()).people.map((p) => p.name)).toEqual(['Luis']);
    expect(mockToast).toHaveBeenLastCalledWith({ message: expect.stringMatching(/Nothing was changed/) });
  });

  it('leaving a screen with unsaved choices asks; Stay keeps them, Leave goes', async () => {
    const Guard = ({ on }: { on: boolean }) => { useLeaveGuard(on); return null; };
    const ui = await render(<Guard on={false} />);
    expect(mockPrevent!.on).toBe(false);
    await act(async () => { ui.rerender(<Guard on />); });
    const repeat = jest.fn();
    mockPrevent!.cb({ repeat });
    expect(alerts[0]!.title).toBe('Leave this screen?');
    expect(repeat).not.toHaveBeenCalled();
    await act(async () => { alerts[0]!.buttons!.find((b) => b.text === 'Leave')!.onPress!(); });
    expect(repeat).toHaveBeenCalledTimes(1);
  });
});

describe('temporary copies', () => {
  const stage = () => {
    disk.dirs.add('file:///cache/expo-sharing-tmp').add('file:///cache/expo-sharing-tmp/s1').add('file:///cache/DocumentPicker');
    disk.files.set('file:///cache/expo-sharing-tmp/s1/clarity.claritybackup.json', new Uint8Array(1));
    disk.files.set('file:///cache/DocumentPicker/statement.csv', new Uint8Array(1));
    disk.files.set('file:///cache/other-library/photo.jpg', new Uint8Array(1)); // not a copy of Clarity's files
  };
  const backup = async () => (await store().makeBackupFile('ios', NOW)).text;
  const pressDelete = async () => {
    confirmWipe(s.wipe);
    await act(async () => { alerts.at(-1)!.buttons!.find((b) => b.text === 'Delete permanently')!.onPress!(); await new Promise((r) => setImmediate(r)); });
    for (let i = 0; i < 50 && s.phase.kind === 'ready'; i++) await act(async () => { await new Promise((r) => setImmediate(r)); });
  };

  it('restoring a backup removes the copies exported from the old data at once', async () => {
    await start();
    const text = await backup();
    await withSharedFile('old-vault.csv', 'x', async () => undefined);
    stage();
    await act(async () => { await s.restore(text, { passphrase: PASS }); });
    expect(names()).toEqual(['photo.jpg']);
  });

  it('a refused restore keeps them: the old data is still here', async () => {
    await start();
    const text = await backup();
    await withSharedFile('mine.csv', 'x', async () => undefined);
    await act(async () => { await expect(s.restore(text, { passphrase: 'the wrong passphrase' })).rejects.toThrow(); });
    expect(names()).toEqual(['mine.csv']);
  });

  it('a copy that could not go with the restore goes at the next check, without waiting for its hour; a new export keeps its own', async () => {
    await start();
    const text = await backup();
    await withSharedFile('old-vault.csv', 'x', async () => undefined);
    disk.locked = true;
    await act(async () => { await s.restore(text, { passphrase: PASS }); });
    expect(names()).toEqual(['old-vault.csv']);
    disk.locked = false;
    await withSharedFile('new-vault.csv', 'x', async () => undefined); // checks first
    expect(names()).toEqual(['new-vault.csv']);
    removeSharedFiles(Date.now() + KEEP_SHARED_MS - 60_000);
    expect(names()).toEqual(['new-vault.csv']);
    removeSharedFiles(Date.now() + KEEP_SHARED_MS + 60_000);
    expect(names()).toEqual([]);
  });

  it('Delete all data removes every copy Clarity owns, and only those, with no warning', async () => {
    await start();
    await withSharedFile('a.csv', 'x', async () => undefined);
    stage();
    await pressDelete();
    expect(names()).toEqual(['photo.jpg']);
    expect(s.phase.kind).toBe('welcome');
    expect(alerts).toHaveLength(1); // only the question
  });

  it.each(['shared/1/a.csv', 'expo-sharing-tmp/s1/b.json', 'DocumentPicker/c.csv'])('one copy that cannot be removed (%s): says the deletion is not complete; the next start removes it', async (f) => {
    const ui = await start();
    const uri = `file:///cache/${f}`;
    for (let d = uri.slice(0, uri.lastIndexOf('/')); d !== 'file:///cache'; d = d.slice(0, d.lastIndexOf('/'))) disk.dirs.add(d);
    disk.files.set(uri, new Uint8Array(1));
    disk.locked = true;
    await pressDelete();
    expect(s.phase.kind).toBe('welcome');
    expect(alerts.at(-1)!.title).toBe('Deleted, except for a temporary file');
    expect(names()).toHaveLength(1);
    disk.locked = false;
    await act(async () => { ui.unmount(); });
    await render(<SessionProvider><App /></SessionProvider>);
    expect(names()).toEqual([]);
  });

  it('the emptied database file cannot be removed: the data is gone, and it says the deletion is not complete', async () => {
    await start();
    control.noDelete = true;
    await pressDelete();
    expect(s.phase.kind).toBe('welcome');
    expect(alerts.at(-1)!.title).toBe('Deleted, except for a temporary file');
    const d = new SQLiteAdapter();
    expect([await d.loadVaultMeta(), await d.loadRows()]).toEqual([null, []]);
  });

  it('the data cannot be deleted: says nothing was, keeps the data and the copies', async () => {
    await start();
    await withSharedFile('mine.csv', 'x', async () => undefined);
    control.beforeCommit = async () => { throw new Error('disk error'); };
    await pressDelete();
    expect(alerts.at(-1)!.title).toBe('Nothing was deleted');
    expect(names()).toEqual(['mine.csv']);
    expect((await saved()).accounts).toHaveLength(1);
  });

  it('removeAllCopies is true with nothing there', () => { expect(removeAllCopies()).toBe(true); });
});
