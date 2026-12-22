import { act, fireEvent, render, within } from '@testing-library/react-native';
import { applyOps, buildDemoWorkspace, type Ctx, type Op } from '@clarity/data';
import type { CategoryReview, WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() }, Stack: { Screen: () => null }, usePreventRemove: () => undefined }));
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply } = require('@clarity/data');
  return {
    useData: () => React.useSyncExternalStore((cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); }, () => mockData),
    useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false } }),
    useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => Op[]) => {
      mockData = mockApply(mockData, fn({ data: mockData, now: 5, today: '2026-11-13', newId: (p: string) => `${p}_1` }));
      mockListeners.forEach((l) => l());
      return { ok: true };
    },
  };
});

import { router } from 'expo-router';
import ToReview from '../app/to-review';
import Transactions from '../app/(tabs)/transactions';
import { HomeView } from '../src/features/Home';
import { ToastProvider } from '../src/ui/Toast';

/** Phase 22 on mobile (component tests in Node, not a device). Three imported rows added to the sample data. */
const row = (id: string, merchant: string, cents: number, categoryId: string | null, categoryReview: CategoryReview): Op => ({
  t: 'put', table: 'transactions', value: {
    id, accountId: mockData.accounts[0]!.id, date: '2026-11-12', amountCents: cents, kind: 'expense', status: 'confirmed', merchant, categoryId, notes: '',
    provenance: { source: 'import', importBatchId: 'b', rawDescription: `POS ${merchant} 0042`, categoryReview }, createdAt: 1, updatedAt: 1,
  },
});
const tx = (id: string) => mockData.transactions.find((t) => t.id === id)!;
beforeEach(() => {
  mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12));
  mockData = applyOps(mockData, [row('a', 'Trader Joe', -6412, 'cat_groceries', 'rule'), row('b', 'Corner Store', -2000, 'cat_shopping', 'memory'), row('z', 'Zzyx', -1500, null, 'none')]);
});
const open = () => render(<ToastProvider><ToReview /></ToastProvider>);

describe('mobile To review', () => {
  it('Transactions and Home lead to it only while something waits', async () => {
    const t = await render(<ToastProvider><Transactions /></ToastProvider>);
    expect(t.getByText('3 imported transactions to review')).toBeTruthy();
    await act(async () => { fireEvent.press(t.getByTestId('tx-to-review')); });
    expect(router.push).toHaveBeenCalledWith('/to-review');
    await t.unmount();
    const actions = { explain: jest.fn(), open: jest.fn(), add: jest.fn() };
    const home = (d: WorkspaceData) => <HomeView data={d} today="2026-11-13" backup={{ due: false, reason: null }} actions={actions} />;
    const h = await render(home(mockData));
    await act(async () => { fireEvent.press(h.getByText('3 imported transactions to review')); });
    expect(actions.open).toHaveBeenCalledWith('/to-review');
    await h.rerender(home(buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12))));
    expect(h.queryByTestId('home-to-review')).toBeNull();
  });

  it('shows what each row is and why it has its category; no category comes first', async () => {
    const ui = await open();
    expect(within(ui.getByTestId('review-needs')).getAllByTestId('review-row')).toHaveLength(1);
    const check = within(ui.getByTestId('review-check'));
    expect(check.getAllByTestId('review-row')).toHaveLength(2);
    expect(check.getByText('POS Trader Joe 0042')).toBeTruthy();
    expect(check.getByText('−$64.12')).toBeTruthy();
    expect(check.getByText('Suggested by Clarity')).toBeTruthy();
    expect(check.getByText('Same as last time')).toBeTruthy();
  });

  it('picking another category saves nothing until Confirm', async () => {
    const ui = await open();
    await act(async () => { fireEvent.press(ui.getByLabelText('Category for Trader Joe: Groceries. Suggested by Clarity')); });
    await act(async () => { fireEvent.press(within(ui.getByTestId('review-choices')).getByText('Dining out')); });
    expect(tx('a').categoryId).toBe('cat_groceries');
    expect(ui.getByLabelText('Category for Trader Joe: Dining out. Your choice')).toBeTruthy();
    await act(async () => { fireEvent.press(ui.getByLabelText('Confirm: Trader Joe')); });
    expect(tx('a')).toMatchObject({ categoryId: 'cat_dining', amountCents: -6412 });
    expect(tx('a').provenance.categoryReview).toBeUndefined();
    expect(ui.getAllByTestId('review-row')).toHaveLength(2);
  });

  it('Confirm all 2 leaves the row with no category; leaving that one uncategorized empties the list', async () => {
    const ui = await open();
    await act(async () => { fireEvent.press(ui.getByText('Confirm all 2')); });
    expect(ui.getAllByTestId('review-row')).toHaveLength(1);
    expect(tx('z').provenance.categoryReview).toBe('none');
    await act(async () => { fireEvent.press(ui.getByLabelText('Leave uncategorized: Zzyx')); });
    expect(tx('z').categoryId).toBeNull();
    expect(ui.getByText('All caught up')).toBeTruthy();
  });
});
