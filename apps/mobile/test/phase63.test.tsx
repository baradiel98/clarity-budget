import { randomBytes } from 'node:crypto';
import { useSyncExternalStore } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createAccount, createRecurring, DATE_PASSED, MemoryAdapter, onboard, WorkspaceStore, type Op } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: () => mockBack() }, Stack: { Screen: () => null } }));
let mockStore: WorkspaceStore;
const mockToday = '2026-12-26';
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    useData: () => React.useSyncExternalStore((cb: () => void) => mockStore.subscribe(cb), () => mockStore.data),
    useSession: () => ({ today: mockToday, pendingRecoveryKey: null }),
    useStore: () => ({ store: mockStore, demo: false }),
    useRun: () => async (fn: (ctx: unknown) => unknown, opts: { undoLabel?: string } = {}) => {
      try {
        await mockStore.apply(() => { const r = fn(mockStore.ctx(1, mockToday)) as Op[] | { ops: Op[] }; return Array.isArray(r) ? r : r.ops; }, opts);
        return { ok: true };
      } catch (e) { return { ok: false, errors: (e as { issues?: unknown[] }).issues ?? [{ field: 'form', message: String(e) }] }; }
    },
  };
});

import CaptureScreen from '../app/capture';
import RecurringForm, { setRecurringEdit } from '../app/recurring';
import { captureStore } from '../src/state/capture';
import { ToastProvider } from '../src/ui/Toast';

/** Phase 63 (owner) on the phone app: component tests in Node with a real encrypted store, not a device. */
jest.setTimeout(120_000);
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
beforeEach(async () => {
  mockBack.mockClear();
  captureStore.clear();
  const { store } = await WorkspaceStore.create(new MemoryAdapter(), provider, 'correct horse battery', { withRecoveryKey: false, now: 1 });
  await store.apply(onboard(store.ctx(1, mockToday), { checkingBalanceCents: 200000 }));
  await store.apply(createAccount(store.ctx(1, mockToday), { name: 'Visa', type: 'credit_card', currentBalanceCents: 0 }).ops);
  mockStore = store;
});
const captured = () => mockStore.data.transactions.filter((t) => t.provenance.source === 'capture').length;

describe('Capture: Approve', () => {
  it('pressed twice saves once; its Undo does not answer to the end of a double tap, and then puts the drafts back', async () => {
    const ui = await render(<ToastProvider><CaptureScreen /></ToastProvider>);
    await fireEvent.changeText(ui.getByTestId('capture-text'), 'Today $12 at Cafe, $20 at Bakery');
    await fireEvent.press(ui.getByTestId('capture-read'));
    expect(await ui.findAllByTestId('draft')).toHaveLength(2);
    const approve = ui.getByTestId('approve-all');
    await act(async () => { approve.props.onClick?.({ persist() {}, stopPropagation() {} }); approve.props.onClick?.({ persist() {}, stopPropagation() {} }); });
    expect(await ui.findByTestId('capture-saved')).toHaveTextContent('Saved 2 transactions from Capture.');
    expect(captured()).toBe(2);
    const finger = async () => { const undo = ui.getByText('Undo'); await fireEvent(undo, 'pressIn'); await fireEvent.press(undo); };
    await finger();
    expect(captured()).toBe(2);
    await wait(1200);
    await finger();
    await wait(50);
    expect(captured()).toBe(0);
    expect(ui.queryByTestId('capture-saved')).toBeNull();
    expect(captureStore.get().drafts).toHaveLength(2);
  });
});

describe('the schedule form', () => {
  const day = (date: string) => createRecurring(mockStore.ctx(1, '2026-12-20'), { name: 'Tires', kind: 'bill', accountId: mockStore.data.accounts[0]!.id, categoryId: null, schedule: { freq: 'once', date }, amount: { type: 'fixed', cents: 30000 } });
  function Item() { const r = useSyncExternalStore((cb) => mockStore.subscribe(cb), () => mockStore.data.recurring[0]!); return <RecurringForm key={r.id} />; }
  it('keeps an overdue one-time item on its own day when only its name changes', async () => {
    const { ops, item } = day('2026-12-22');
    await mockStore.apply(ops);
    setRecurringEdit({ item, kind: 'bill' });
    const ui = await render(<ToastProvider><Item /></ToastProvider>);
    await fireEvent.changeText(ui.getByDisplayValue('Tires'), 'New tires');
    await fireEvent.press(ui.getByText('Save'));
    await wait(20);
    expect(mockBack).toHaveBeenCalled();
    expect(mockStore.data.recurring.map((r) => [r.name, r.schedule])).toEqual([['New tires', { freq: 'once', date: '2026-12-22' }]]);
  });
  it('refuses a day that has passed, in plain words, and saves nothing', async () => {
    const { ops, item } = day('2026-12-22');
    await mockStore.apply(ops);
    setRecurringEdit({ item: { ...item, schedule: { freq: 'once', date: '2026-12-21' } }, kind: 'bill' }); // the form holds another past day
    const ui = await render(<ToastProvider><Item /></ToastProvider>);
    await fireEvent.press(ui.getByText('Save'));
    await wait(20);
    expect(ui.getByText(DATE_PASSED())).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockStore.data.recurring[0]!.schedule).toEqual({ freq: 'once', date: '2026-12-22' });
  });
});
