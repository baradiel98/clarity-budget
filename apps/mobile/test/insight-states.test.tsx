import { randomBytes } from 'node:crypto';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';
import { TABLES } from '@clarity/shared';
import { Text } from 'react-native';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
// A real encrypted store (in memory) behind the session hooks: the saved path, as in the app (not demo mode).
let mockStore: WorkspaceStore;
let mockDemo = false;
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    useData: () => React.useSyncExternalStore((cb: () => void) => mockStore.subscribe(cb), () => mockStore.data),
    useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null }),
    useStore: () => ({ store: mockStore, demo: mockDemo }),
    useRun: () => async (fn: (ctx: unknown) => unknown, opts: { undoLabel?: string } = {}) => {
      const r = fn(mockStore.ctx(Date.UTC(2026, 10, 13, 12), '2026-11-13')) as Op[] | { ops: Op[] };
      await mockStore.apply(Array.isArray(r) ? r : r.ops, opts);
      return { ok: true };
    },
  };
});

import Insights from '../app/insights';
import { InsightsProvider, useInsightCount } from '../src/state/insights';
import { insightsWorkspace } from '../../../packages/insights/test/fixtures/workspace';

/**
 * Phase 6F on mobile (component tests in Node with a real encrypted store; not a simulator or a device): a dismissal or
 * "Mark as reviewed" is saved in the workspace and survives lock → unlock; Reviewed findings stay listed but aren't
 * counted on Home.
 */
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const adapter = new MemoryAdapter('phone');
function Count() { return <Text testID="home-count">{useInsightCount()}</Text>; }
const show = async (k: string) => { const ui = await render(<InsightsProvider key={k}><Count /><Insights /></InsightsProvider>); await settle(); return ui; };
const card = (ui: Awaited<ReturnType<typeof show>>, payee: string) => ui.queryAllByTestId('insight').find((r) => within(r).queryByText(payee));

beforeAll(async () => {
  const { store } = await WorkspaceStore.create(adapter, provider, 'correct horse battery', { withRecoveryKey: false, now: Date.UTC(2026, 10, 13) });
  const d = insightsWorkspace();
  const ops: Op[] = [];
  for (const t of TABLES) {
    if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: { ...d.settings, onboardingComplete: true } });
    else for (const v of d[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  }
  await store.apply(ops);
  mockStore = store;
}, 120_000);

/** Phase 28: Dismiss and Mark as reviewed are under a finding's More. */
const more = (ui: Awaited<ReturnType<typeof show>>, payee: string) => act(async () => { fireEvent.press(within(card(ui, payee)!).getByTestId('insight-why-toggle')); });

describe('Insights · saved dismissal and acknowledgement (mobile)', () => {
  it('dismiss and mark as reviewed are saved; both survive lock → unlock; Home counts only unreviewed, listed findings', async () => {
    const ui = await show('1');
    expect(ui.getByTestId('home-count')).toHaveTextContent('4'); // the four repeated payments (Likely and Possible)
    expect(ui.getByTestId('insights-dismiss-note')).toHaveTextContent('until its evidence changes', { exact: false });
    await more(ui, 'City Gym');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss insight: City Gym')); });
    await more(ui, 'Musikdienst');
    await act(async () => { fireEvent.press(ui.getByLabelText('Mark as reviewed: Musikdienst')); });
    expect(card(ui, 'City Gym')).toBeUndefined();
    expect(within(card(ui, 'Musikdienst')!).getByTestId('insight-reviewed')).toHaveTextContent('Reviewed');
    expect(ui.getByTestId('home-count')).toHaveTextContent('2'); // dismissed and reviewed aren't counted
    expect(mockStore.data.insightStates.map((s) => s.status).sort()).toEqual(['acknowledged', 'dismissed']);
    expect(mockStore.data.insightStates.every((s) => /^ins_[0-9a-z]{16}$/.test(s.id))).toBe(true);
    // lock → unlock: a fresh store reads the same encrypted rows
    const mk = mockStore.exportMasterKey().slice();
    mockStore.lock();
    mockStore = await WorkspaceStore.unlock(adapter, provider, { masterKey: mk });
    await ui.rerender(<InsightsProvider key="2"><Count /><Insights /></InsightsProvider>);
    await settle();
    expect(card(ui, 'City Gym')).toBeUndefined();
    expect(within(card(ui, 'Musikdienst')!).getByTestId('insight-reviewed')).toBeTruthy();
    expect(ui.getByTestId('home-count')).toHaveTextContent('2');
    // Show dismissed removes the saved dismissal through the store
    await act(async () => { fireEvent.press(ui.getByTestId('insights-restore')); });
    expect(card(ui, 'City Gym')).toBeTruthy();
    expect(mockStore.data.insightStates.map((s) => s.status)).toEqual(['acknowledged']);
    expect(ui.getByTestId('home-count')).toHaveTextContent('3');
  }, 120_000);

  it('demo mode stays session-only: dismissing hides the finding but writes nothing to the workspace', async () => {
    mockDemo = true;
    const before = JSON.stringify(mockStore.data.insightStates);
    const rows = adapter.rows.size;
    const ui = await show('demo');
    await more(ui, 'Lunch Club');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss insight: Lunch Club')); });
    expect(card(ui, 'Lunch Club')).toBeUndefined();
    expect(JSON.stringify(mockStore.data.insightStates)).toBe(before);
    expect(adapter.rows.size).toBe(rows);
    expect(ui.getByTestId('insights-dismiss-note')).toHaveTextContent('until Clarity is closed or locked', { exact: false });
    mockDemo = false;
  });
});
