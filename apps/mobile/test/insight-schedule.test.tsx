import { randomBytes } from 'node:crypto';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { useSyncExternalStore } from 'react';
import { createRecurring, MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';
import { detectRecurringPayments, SCHEDULE_PROPOSAL_UI, scheduleProposal } from '@clarity/insights';
import { TABLES } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
// navigation: a tiny route store, so one app tree stays mounted while the screens change (as in the app's Stack)
const mockRoute = { path: '/insights', visit: 0, listeners: new Set<() => void>(), go(p: string) { this.path = p; this.visit++; this.listeners.forEach((l) => l()); } };
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => { mockPush(p); mockRoute.go(p); }, back: () => mockRoute.go('/insights') },
  Stack: { Screen: () => null },
}));
let mockStore: WorkspaceStore;
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    useData: () => React.useSyncExternalStore((cb: () => void) => mockStore.subscribe(cb), () => mockStore.data),
    useSession: () => ({ today: '2026-11-21', pendingRecoveryKey: null }),
    useStore: () => ({ store: mockStore, demo: false }),
    useRun: () => async (fn: (ctx: unknown) => unknown) => {
      try {
        const r = fn(mockStore.ctx(Date.UTC(2026, 10, 21, 12), '2026-11-21')) as Op[] | { ops: Op[] };
        await mockStore.apply(Array.isArray(r) ? r : r.ops);
        return { ok: true };
      } catch (e) { return { ok: false, errors: (e as { issues?: unknown[] }).issues ?? [{ field: 'form', message: String(e) }] }; }
    },
  };
});

import Insights from '../app/insights';
import RecurringForm, { setRecurringEdit } from '../app/recurring';
import { InsightsProvider } from '../src/state/insights';
import { ToastProvider } from '../src/ui/Toast';
import { workspace } from '../../../packages/data/test/fixtures/insight-schedule';

/**
 * Phase 8D on mobile (component tests in Node with a real encrypted store; not a simulator or a device): Insights › Add to
 * Planning opens the existing scheduled-item form prefilled; nothing is saved until Save; the saved item is the only
 * change; the payee is then counted as scheduled. Records: packages/data/test/fixtures/insight-schedule.ts (Nov 21, 2026).
 */
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
async function freshStore() {
  const { store } = await WorkspaceStore.create(new MemoryAdapter('phone'), provider, 'correct horse battery', { withRecoveryKey: false, now: Date.UTC(2026, 10, 21) });
  const d = workspace();
  const ops: Op[] = [];
  for (const t of TABLES) {
    if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: d.settings });
    else for (const v of d[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  }
  await store.apply(ops);
  mockStore = store;
}
function Router() {
  const r = useSyncExternalStore((cb) => { mockRoute.listeners.add(cb); return () => { mockRoute.listeners.delete(cb); }; }, () => `${mockRoute.path}#${mockRoute.visit}`);
  return r.startsWith('/recurring') ? <RecurringForm key={r} /> : <Insights key={r} />;
}
type UI = Awaited<ReturnType<typeof render>>;
async function app(): Promise<UI> {
  const ui = await render(<ToastProvider><InsightsProvider><Router /></InsightsProvider></ToastProvider>);
  await shown(ui);
  return ui;
}
/** Insights' findings appear just after the first paint (detection, then the saved states). */
async function shown(ui: UI) { for (let i = 0; i < 40 && ui.queryAllByTestId('insight').length === 0; i++) await settle(); }
const card = (ui: UI, payee: string) => ui.queryAllByTestId('insight').find((r) => within(r).queryByText(payee));
async function press(ui: UI, el: Parameters<typeof fireEvent.press>[0]) { await act(async () => { fireEvent.press(el); }); await settle(); }
async function addToPlanning(ui: UI, payee: string) {
  await press(ui, within(card(ui, payee)!).getByTestId('insight-add-planning'));
  expect(mockPush).toHaveBeenLastCalledWith('/recurring');
}
const type = async (ui: UI, label: string, text: string) => { await act(async () => { fireEvent.changeText(ui.getByLabelText(label), text); }); };
const snapshot = () => JSON.stringify({ t: mockStore.data.transactions, a: mockStore.data.accounts, r: mockStore.data.recurring });

beforeEach(async () => { mockPush.mockClear(); mockRoute.path = '/insights'; mockRoute.visit = 0; await freshStore(); }, 120_000);

describe('Insights › Add to Planning (mobile)', () => {
  it('opens the existing form prefilled (variable Gym: an estimate); nothing saved until Save; Cancel adds nothing and the finding stays', async () => {
    const before = snapshot();
    const ui = await app();
    await addToPlanning(ui, 'Gym');
    expect(snapshot()).toBe(before);
    expect(ui.getByText(SCHEDULE_PROPOSAL_UI.title)).toBeTruthy();
    expect(ui.getByLabelText('Name').props.value).toBe('Gym');
    expect(ui.getByDisplayValue('11.50')).toBeTruthy();
    expect(ui.getByRole('radio', { name: 'Varies' }).props.accessibilityState.selected).toBe(true);
    expect(ui.getAllByTestId('proposal-note').map((x) => x.props.children)).toEqual([
      'The payments varied from $10.00 to $13.00, so the amount is proposed as varying, with $11.50 (the typical payment) as the estimate.',
      'The next date follows the payments’ rhythm from the latest one, on Nov 21.',
    ]);
    await press(ui, ui.getByTestId('recurring-cancel'));
    expect(ui.getByText(SCHEDULE_PROPOSAL_UI.cancelled)).toBeTruthy();
    expect(snapshot()).toBe(before);
    await shown(ui);
    expect(card(ui, 'Gym')).toBeTruthy();
    // the proposal was taken once: the form opened another way (e.g. from Planning) is a plain one
    await act(async () => { mockRoute.go('/recurring'); });
    expect(ui.queryByTestId('proposal-intro')).toBeNull();
    ui.unmount();
  });

  it('every field editable; the user chooses the account when payments came from two; Save adds exactly one item, transactions untouched; the payee is then counted as scheduled', async () => {
    const tx = JSON.stringify(mockStore.data.transactions);
    const ui = await app();
    await press(ui, ui.getByTestId('insights-how'));
    expect(ui.queryByTestId('insights-already-scheduled')).toBeNull(); // no payee is scheduled yet
    await addToPlanning(ui, 'Cleaner');
    // no account guessed: saving without one is refused, nothing saved
    await press(ui, ui.getByTestId('recurring-save'));
    expect(ui.getByTestId('recurring-error').props.children).toBe('Choose the account it is paid from.');
    expect(mockStore.data.recurring).toHaveLength(0);
    // a rename is allowed, with the note that Insights would keep listing the payments
    await type(ui, 'Name', 'House help');
    expect(ui.getByTestId('proposal-renamed').props.children).toBe(SCHEDULE_PROPOSAL_UI.renamed('Cleaner'));
    await type(ui, 'Name', 'Cleaner');
    expect(ui.queryByTestId('proposal-renamed')).toBeNull();
    await press(ui, ui.getByText('Joint'));
    await press(ui, ui.getByRole('radio', { name: 'Subscription' }));
    await press(ui, ui.getByTestId('recurring-save'));
    expect(mockStore.data.recurring).toHaveLength(1);
    expect(mockStore.data.recurring[0]).toMatchObject({ name: 'Cleaner', kind: 'subscription', accountId: 'joint', amount: { type: 'fixed', cents: 8000 }, schedule: { freq: 'weekly', interval: 2, anchor: '2026-11-21' }, trackFrom: '2026-11-21' });
    expect(JSON.stringify(mockStore.data.transactions)).toBe(tx);
    expect(ui.getByText(SCHEDULE_PROPOSAL_UI.saved('Cleaner'))).toBeTruthy();
    await shown(ui);
    expect(card(ui, 'Cleaner')).toBeUndefined();
    await press(ui, ui.getByTestId('insights-how'));
    expect(ui.getByTestId('insights-already-scheduled')).toBeTruthy(); // now counted as scheduled
    ui.unmount();
  });

  it('created elsewhere while the form was open (another tab): refused as already planned; no duplicate', async () => {
    const ui = await app();
    await addToPlanning(ui, 'Bookshop');
    expect(ui.getByLabelText('Name').props.value).toBe('Bookshop');
    expect(ui.getByDisplayValue('24.50')).toBeTruthy(); // the same every time
    await act(async () => { await mockStore.apply(createRecurring(mockStore.ctx(Date.UTC(2026, 10, 21, 12), '2026-11-21'), { name: 'Bookshop', kind: 'bill', accountId: 'card', categoryId: 'shop', schedule: { freq: 'monthly', interval: 1, day: 10, anchor: '2026-12-10' }, amount: { type: 'fixed', cents: 2450 } }).ops); });
    await press(ui, ui.getByTestId('recurring-save'));
    expect(ui.getByTestId('recurring-error').props.children).toBe('These payments are already planned as “Bookshop” (it was added or linked since this form opened). Nothing was added; open Planning to check it.');
    expect(mockStore.data.recurring).toHaveLength(1);
    ui.unmount();
  });

  it('a payment deleted while the form was open: refused as stale; a lock (the app unmounts) saves nothing', async () => {
    const ui = await app();
    await addToPlanning(ui, 'Landlord');
    const one = mockStore.data.transactions.find((t) => t.merchant === 'Landlord')!;
    await act(async () => { await mockStore.apply([{ t: 'del', table: 'transactions', id: one.id }]); });
    await press(ui, ui.getByTestId('recurring-save'));
    expect(ui.getByTestId('recurring-error').props.children).toMatch(/^Your records changed since this form opened/);
    expect(mockStore.data.recurring).toHaveLength(0);
    // lock while a form is open: the unlocked app (and the form) unmounts; nothing is saved
    await press(ui, ui.getByTestId('recurring-cancel'));
    await shown(ui);
    await addToPlanning(ui, 'Gym');
    ui.unmount();
    mockStore.lock();
    expect(mockStore.data.recurring).toHaveLength(0);
    // the hand-off was taken by the form when it opened: nothing is left to reopen it
    setRecurringEdit({ kind: 'bill' });
  });
});
