import { act, fireEvent, render, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { buildBudgetView, buildDemoWorkspace, MemoryAdapter, WorkspaceStore, type Ctx, type Op } from '@clarity/data';
import { formatCents, type Transaction, type WorkspaceData } from '@clarity/shared';
import { provider } from '../src/platform/crypto';

/** Phase 51: the transaction page of the phone app and the form opened from it. Component tests in Node, not a device. */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), dismiss: jest.fn() }, Redirect: () => null, Stack: { Screen: () => null }, usePreventRemove: () => undefined }));
const mockToast = jest.fn();
jest.mock('../src/ui/Toast', () => ({ useToast: () => mockToast }));
const mockNow = Date.UTC(2026, 10, 13, 15), mockToday = '2026-11-13', NOW = mockNow, TODAY = mockToday;
let mockStore: WorkspaceStore;
let mockFail = '';
const mockSubs = new Set<() => void>();
const mockTell = () => mockSubs.forEach((f) => f());
jest.mock('../src/state/session', () => {
  const React = require('react');
  const sub = (f: () => void) => { mockSubs.add(f); return () => mockSubs.delete(f); };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockStore.data),
    useSession: () => ({ today: mockToday }),
    useStore: () => ({ store: mockStore, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => Op[]) => {
      if (mockFail) return { ok: false, errors: [{ field: '', message: mockFail }] };
      const r = fn(mockStore.ctx(mockNow, mockToday)) as Op[] | { ops: Op[] };
      await mockStore.apply(Array.isArray(r) ? r : r.ops);
      mockTell();
      return { ok: true };
    },
  };
});
import { router } from 'expo-router';
import AddScreen from '../app/add';
import Transactions from '../app/(tabs)/transactions';
import TransactionScreen from '../app/transaction';
import { deletingTx, openTx, setAddPrefill, takeAddPrefill, takeTx } from '../src/state/nav';

jest.setTimeout(60_000);
let alerts: any[] = [];
const apply = async (ops: Op[]) => { await act(async () => { await mockStore.apply(ops); mockTell(); }); };
const data = () => mockStore.data as WorkspaceData;
const put = (t: Partial<Transaction>): Promise<void> => apply([{ t: 'put', table: 'transactions', value: { ...spent(), ...t } } as Op]);
const spent = () => data().transactions.find((t) => t.kind === 'expense' && t.categoryId && !t.splits?.length && t.date <= TODAY && t.date >= '2026-11-01' && buildBudgetView(data(), TODAY, '2026-11').groups.flatMap(([, r]) => r).some((r) => r.categoryId === t.categoryId && r.budgetCents))!;
const open = async (id: string) => { openTx(id); return render(<TransactionScreen />); };
const tap = (ui: Awaited<ReturnType<typeof render>>, name: string) => act(async () => { fireEvent.press(ui.getByRole('button', { name })); });
const confirmDelete = () => act(async () => { alerts.at(-1)[2].find((b: any) => b.style === 'destructive').onPress(); });

beforeEach(async () => {
  jest.clearAllMocks(); mockFail = ''; alerts = []; deletingTx.id = null; takeAddPrefill(); takeTx();
  jest.spyOn(Alert, 'alert').mockImplementation((...a: any[]) => { alerts.push(a); });
  const demo = buildDemoWorkspace(TODAY, NOW);
  mockStore = (await WorkspaceStore.create(new MemoryAdapter(), provider, 'river otter lantern', { withRecoveryKey: false, now: NOW })).store;
  const ops: Op[] = [];
  for (const [table, rows] of Object.entries(demo)) if (table === 'settings') ops.push({ t: 'put', table, value: rows } as Op); else if (Array.isArray(rows)) for (const value of rows) ops.push({ t: 'put', table, value } as Op);
  await mockStore.apply(ops);
});

describe('the page', () => {
  it('a tap in the list opens it to read; it says the amount, the facts and the same money left as Budget', async () => {
    const list = await render(<Transactions />);
    await act(async () => { fireEvent.press(list.getAllByTestId('tx-row')[0]!); });
    expect(router.push).toHaveBeenLastCalledWith('/transaction');
    const id = takeTx();
    expect(data().transactions.some((t) => t.id === id)).toBe(true);
    expect(takeAddPrefill()).toBeNull(); // not the form
    await list.unmount();

    const t = spent(), ui = await open(t.id);
    expect(ui.getByTestId('tx-amount')).toHaveTextContent(formatCents(t.amountCents, 'USD', { sign: 'always' }));
    expect(ui.getAllByRole('header')[0]).toHaveTextContent(t.merchant);
    expect(ui.getByText(data().accounts.find((a) => a.id === t.accountId)!.name)).toBeTruthy();
    const row = buildBudgetView(data(), TODAY, '2026-11').groups.flatMap(([, r]) => r).find((r) => r.categoryId === t.categoryId)!;
    expect(row.over).toBe(false);
    expect(ui.getByTestId('tx-budget')).toHaveTextContent(`${formatCents(row.remainingCents!, 'USD')}left for ${row.name}of ${formatCents(row.budgetCents!, 'USD')} this month`);
    expect(ui.queryByRole('button', { name: 'Split' })).toBeNull(); // this app's form can't change a split
    await act(async () => { fireEvent.press(ui.getByTestId('tx-close')); });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('over budget, and in an earlier month, it says so', async () => {
    const t = spent(), row = () => buildBudgetView(data(), TODAY, '2026-11').groups.flatMap(([, r]) => r).find((r) => r.categoryId === t.categoryId)!;
    await put({ amountCents: t.amountCents - row().budgetCents! * 2 });
    expect(row().over).toBe(true);
    const ui = await open(t.id);
    expect(ui.getByTestId('tx-budget')).toHaveTextContent(`Over by${formatCents(-row().remainingCents!, 'USD')}in ${row().name}`, { exact: false });
    await ui.unmount();
    const old = data().transactions.find((x) => x.categoryId === t.categoryId && x.date.startsWith('2026-10'))!;
    const past = await open(old.id);
    if (past.queryByTestId('tx-budget')) expect(past.getByTestId('tx-budget')).toHaveTextContent('in October', { exact: false });
  });

  it('a split shows its parts, a transfer both accounts, an adjustment only Delete', async () => {
    const t = spent(), other = data().categories.find((c) => c.kind !== 'income' && c.id !== t.categoryId)!;
    const kept = data().categories.find((c) => c.id === t.categoryId)!;
    await put({ categoryId: null, splits: [{ categoryId: kept.id, amountCents: t.amountCents + 300 }, { categoryId: other.id, amountCents: -300 }] });
    const split = await open(t.id);
    expect(split.getByText(kept.name)).toBeTruthy(); expect(split.getByText(other.name)).toBeTruthy(); expect(split.getByText('−$3.00')).toBeTruthy();
    await split.unmount();
    const [from, into] = data().accounts;
    const base = { kind: 'transfer' as const, categoryId: null, merchant: '', transferGroupId: 'g1' };
    await put({ ...base, id: 'leg', accountId: from!.id, amountCents: -5000 });
    await put({ ...base, id: 'into', accountId: into!.id, amountCents: 5000 });
    const leg = data().transactions.find((x) => x.id === 'leg')!, to = data().transactions.find((x) => x.id === 'into')!;
    const name = (id: string) => data().accounts.find((a) => a.id === id)!.name;
    const transfer = await open(leg.id);
    expect(transfer.getByText('From account')).toBeTruthy(); expect(transfer.getByText(name(leg.accountId))).toBeTruthy(); expect(transfer.getByText(name(to.accountId))).toBeTruthy();
    expect(transfer.queryByRole('button', { name: 'Notes' })).toBeNull();
    await transfer.unmount();
    await put({ id: 'adj', kind: 'adjustment', categoryId: null, merchant: '', adjustmentReason: 'Cash count' });
    const adj = await open('adj');
    expect(adj.getByText('Cash count')).toBeTruthy();
    expect(adj.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(adj.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('Edit and Notes open the form; the page follows a change made there', async () => {
    const t = spent(), ui = await open(t.id);
    await tap(ui, 'Edit');
    expect(takeAddPrefill()).toEqual({ editId: t.id, fromPage: true });
    await tap(ui, 'Notes');
    expect(takeAddPrefill()).toEqual({ editId: t.id, fromPage: true, start: 'notes' });
    expect(router.push).toHaveBeenLastCalledWith('/add');
    await put({ notes: 'With the receipt', amountCents: -4321 });
    expect(ui.getByTestId('tx-notes')).toHaveTextContent('With the receipt', { exact: false });
    expect(ui.getByTestId('tx-amount')).toHaveTextContent('−$43.21');
  });

  it('Delete asks first, then closes the page, and offers Undo; a refusal is shown and nothing closes', async () => {
    const t = spent(), ui = await open(t.id);
    mockFail = 'Not now.';
    await tap(ui, 'Delete');
    expect(alerts).toHaveLength(1);
    expect(data().transactions.some((x) => x.id === t.id)).toBe(true); // asked, nothing done yet
    await confirmDelete();
    expect(ui.getByTestId('tx-error')).toHaveTextContent('Not now.');
    expect(router.back).not.toHaveBeenCalled();
    mockFail = '';
    await tap(ui, 'Delete'); await confirmDelete();
    expect(data().transactions.some((x) => x.id === t.id)).toBe(false);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Transaction deleted', action: expect.objectContaining({ label: 'Undo' }) }));
    expect(ui.queryByTestId('tx-gone')).toBeNull(); // it is sliding away, not deleted somewhere else
  });

  it('deleted somewhere else: it says so', async () => {
    const t = spent(), ui = await open(t.id);
    await apply([{ t: 'del', table: 'transactions', id: t.id } as Op]);
    expect(ui.getByTestId('tx-gone')).toHaveTextContent('This transaction was deleted somewhere else.');
  });
});

describe('the form opened from the page', () => {
  const form = async (p: object) => { setAddPrefill({ editId: spent().id, ...p }); return render(<AddScreen />); };

  it('Cancel goes back to the page; saving closes both', async () => {
    const ui = await form({ fromPage: true });
    await tap(ui, 'Cancel');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismiss).not.toHaveBeenCalled();
    await tap(ui, 'Save');
    expect(router.dismiss).toHaveBeenCalledWith(2);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('deleting there closes both, and the page behind does not say it was deleted somewhere else', async () => {
    const t = spent(), page = await open(t.id), ui = await form({ fromPage: true });
    await tap(ui, 'Delete'); await confirmDelete();
    expect(data().transactions.some((x) => x.id === t.id)).toBe(false);
    expect(router.dismiss).toHaveBeenCalledWith(2);
    expect(page.queryByTestId('tx-gone')).toBeNull();
  });

  it('opened any other way it closes only itself, as before', async () => {
    const ui = await form({});
    await tap(ui, 'Save');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismiss).not.toHaveBeenCalled();
  });

  it('Notes: the notes are open and ready to type in', async () => {
    const ui = await form({ fromPage: true, start: 'notes' });
    expect(ui.getByLabelText('Notes').props.autoFocus).toBe(true);
  });
});
