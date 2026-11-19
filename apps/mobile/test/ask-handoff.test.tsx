import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { useState, useSyncExternalStore } from 'react';
import { Text } from 'react-native';
import { addTransaction, buildDemoWorkspace, engineInput, MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { canIAfford } from '@clarity/engine';
import { createNobleProvider } from '@clarity/security/noble';
import { formatCents, TABLES } from '@clarity/shared';
import { HANDOFF_FILLED, type PendingHandoff } from '@clarity/ask';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: { Success: 'success' } }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-secure-store', () => ({ setItemAsync: jest.fn(), getItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
// navigation: a tiny route store, so one AskSession stays mounted while the screens change (as in the app's Stack)
const mockRoute = { path: '/ask', listeners: new Set<() => void>(), go(p: string) { this.path = p; this.listeners.forEach((l) => l()); } };
const mockPushes: unknown[] = [];
jest.mock('expo-router', () => ({
  router: { push: (p: unknown) => { mockPushes.push(p); mockRoute.go(p as string); }, replace: (p: unknown) => { mockPushes.push(p); mockRoute.go(p as string); }, back: () => mockRoute.go('/ask') },
  Stack: { Screen: () => null },
  usePreventRemove: () => undefined,
}));
// the simulation is counted: opening What-if from Ask must not run it for the handed-over change
const mockSimulate = jest.fn();
jest.mock('@clarity/data', () => {
  const actual = jest.requireActual('@clarity/data');
  return { ...actual, simulate: (...a: unknown[]) => { mockSimulate(a); return actual.simulate(...a); } };
});
let mockStore: WorkspaceStore;
jest.mock('../src/state/session', () => {
  const React = require('react');
  const sub = (cb: () => void) => mockStore.subscribe(cb);
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockStore.data),
    useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null }),
    useStore: () => ({ store: mockStore, demo: false }),
    useWorkspaceRevision: () => React.useSyncExternalStore(sub, () => mockStore.currentRevision),
    useRun: () => async () => { throw new Error('nothing may be saved'); },
  };
});

import AskScreen from '../app/ask';
import AffordScreen from '../app/afford';
import CaptureScreen from '../app/capture';
import WhatIfScreen from '../app/what-if';
import { AskSession, useHandoffs } from '../src/state/ask';
import { captureStore } from '../src/state/capture';
import { InsightsProvider } from '../src/state/insights';
import { ThemeProvider } from '../src/ui/theme';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 7D on mobile (component tests in Node with a real encrypted store; not a simulator or a device): Ask hands its
 * resolved details to Capture, What-if and Can I afford?, which open filled in for review; nothing is saved, added or
 * calculated by the handoff. Sample data, Fri Nov 13, 2026.
 */
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
async function sampleStore(): Promise<WorkspaceStore> {
  const { store } = await WorkspaceStore.create(new MemoryAdapter('phone'), provider, 'correct horse battery', { withRecoveryKey: false, now: SAMPLE_NOW });
  const d = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
  const ops: Op[] = [];
  for (const t of TABLES) {
    if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: { ...d.settings, onboardingComplete: true } });
    else for (const v of d[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  }
  await store.apply(ops);
  return store;
}
function Router() {
  const path = useSyncExternalStore((cb) => { mockRoute.listeners.add(cb); return () => mockRoute.listeners.delete(cb); }, () => mockRoute.path);
  return path === '/capture' ? <CaptureScreen /> : path === '/what-if' ? <WhatIfScreen /> : path === '/afford' ? <AffordScreen /> : <AskScreen />;
}
const app = (k = 'a', extra: React.ReactNode = null) => <ThemeProvider preference="light" key={k}><ToastProvider><InsightsProvider><AskSession><Router />{extra}</AskSession></InsightsProvider></ToastProvider></ThemeProvider>;
async function askQ(ui: Awaited<ReturnType<typeof render>>, q: string) {
  await act(async () => { fireEvent.changeText(ui.getByTestId('ask-input'), q); });
  await act(async () => { fireEvent(ui.getByTestId('ask-input'), 'submitEditing'); });
  return ui.getAllByTestId('ask-entry')[0]!;
}
const textOf = (el: { children: unknown[] }): string => el.children.map((c) => (typeof c === 'string' ? c : textOf(c as { children: unknown[] }))).join('');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const fetchSpy = jest.fn();
let snapshot = '';

beforeAll(async () => { mockStore = await sampleStore(); (globalThis as { fetch?: unknown }).fetch = fetchSpy; }, 120_000);
beforeEach(() => { mockRoute.path = '/ask'; mockPushes.length = 0; mockSimulate.mockClear(); captureStore.clear(); snapshot = JSON.stringify(mockStore.data); });
afterEach(() => { expect(JSON.stringify(mockStore.data)).toBe(snapshot); }); // opening a handoff never changes the workspace
afterAll(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  // only plain route names: no private details in navigation
  for (const p of mockPushes) expect(['/capture', '/what-if', '/afford']).toContain(p);
});

describe('Capture', () => {
  it('the sentence arrives unchanged in the text box; nothing is read or saved until the user does it', async () => {
    const ui = await render(app());
    const q = 'I spent $45 at Walmart yesterday';
    const e = await askQ(ui, q);
    expect(within(e).getByTestId('ask-handoff-capture')).toHaveTextContent('Open Capture');
    expect(e).toHaveTextContent('Opens with this information filled in for you to review. Nothing is saved automatically.', { exact: false });
    await act(async () => { fireEvent.press(within(e).getByTestId('ask-handoff-capture')); });
    await settle();
    expect(mockRoute.path).toBe('/capture');
    expect(ui.getByTestId('capture-text').props.value).toBe(q);
    expect(captureStore.get().drafts).toEqual([]); // not read
    expect(ui.queryByTestId('capture-saved')).toBeNull();
  });
  it('text already in Capture is kept; the sentence is added once', async () => {
    captureStore.set({ text: 'Lunch $12' });
    const ui = await render(app('keep'));
    await askQ(ui, 'I spent $45 at Walmart yesterday');
    await act(async () => { fireEvent.press(ui.getByTestId('ask-handoff-capture')); });
    await settle();
    expect(captureStore.get().text).toBe('Lunch $12\nI spent $45 at Walmart yesterday');
  });
});

describe('What-if: the change form opens filled in; nothing is added or calculated until Add change', () => {
  const cases: [string, string, (ui: Awaited<ReturnType<typeof render>>) => void][] = [
    ['What if I spend $300 today from Everyday Checking?', 'Add: Purchase', (ui) => expect(ui.getByTestId('whatif-amount').props.value).toBe('300.00')],
    ['What if I get $500 on Dec 5 into Everyday Checking?', 'Add: Income', (ui) => expect(ui.getByTestId('whatif-amount').props.value).toBe('500.00')],
    ['What if I skip Rent?', 'Add: Skip a scheduled item', (ui) => expect(ui.getAllByTestId('whatif-occurrence-option').filter((o) => o.props.accessibilityState?.checked).map((o) => textOf(o))).toEqual([expect.stringContaining('Rent')])],
    ['What if I move Rent to Dec 4?', 'Add: Move a scheduled item', (ui) => expect(ui.getAllByTestId('whatif-occurrence-option').filter((o) => o.props.accessibilityState?.checked).map((o) => textOf(o))).toEqual([expect.stringContaining('Rent')])],
    ['What if Electricity is $150?', 'Add: Change a scheduled amount', (ui) => expect(ui.getByTestId('whatif-amount').props.value).toBe('150.00')],
  ];
  for (const [q, title, check] of cases) {
    it(q, async () => {
      const ui = await render(app(q));
      const e = await askQ(ui, q);
      mockSimulate.mockClear(); // Ask's own answer used the simulation; from here on it must not run until Add change
      await act(async () => { fireEvent.press(within(e).getByTestId('ask-handoff-what_if')); });
      await settle();
      expect(mockRoute.path).toBe('/what-if');
      expect(ui.getByTestId('whatif-form')).toBeTruthy();
      expect(ui.getByText(title)).toBeTruthy();
      expect(ui.getByTestId('whatif-handoff-note')).toHaveTextContent(HANDOFF_FILLED, { exact: false });
      expect(ui.getByTestId('whatif-save')).toHaveTextContent('Add change');
      check(ui);
      expect(mockSimulate).not.toHaveBeenCalled();
      await act(async () => { fireEvent.press(ui.getByTestId('whatif-save')); });
      await settle();
      expect(mockSimulate).toHaveBeenCalled();
      expect(ui.getByText('Changes (1)')).toBeTruthy();
    });
  }
  it('Cancel leaves no change and no pending handoff; opening What-if again starts empty', async () => {
    const ui = await render(app('cancel'));
    await askQ(ui, 'What if I skip Rent?');
    await act(async () => { fireEvent.press(ui.getByTestId('ask-handoff-what_if')); });
    await settle();
    await act(async () => { fireEvent.press(ui.getByText('Cancel')); });
    await settle();
    expect(ui.getByText('Changes (0)')).toBeTruthy();
    await act(async () => { mockRoute.go('/ask'); });
    await act(async () => { mockRoute.go('/what-if'); });
    await settle();
    expect(ui.queryByTestId('whatif-form')).toBeNull();
  });
});

describe('Can I afford?', () => {
  it('opens with the resolved amount, date and account; the verdict is the screen’s own calculation; nothing saved', async () => {
    const ui = await render(app('afford'));
    const e = await askQ(ui, 'Can I afford $300 on Nov 20 from Everyday Checking?');
    await act(async () => { fireEvent.press(within(e).getByTestId('ask-handoff-afford')); });
    await settle();
    expect(mockRoute.path).toBe('/afford');
    expect(ui.getByTestId('afford-handoff-note')).toHaveTextContent(HANDOFF_FILLED);
    expect(ui.getByTestId('afford-amount')).toHaveTextContent('$300.00');
    expect(ui.getByTestId('afford-date')).toHaveTextContent('Nov 20', { exact: false });
    const chk = mockStore.data.accounts.find((a) => a.name === 'Everyday Checking')!;
    expect(ui.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => textOf(b))).toEqual(['Everyday Checking']);
    const expected = canIAfford(engineInput(mockStore.data, SAMPLE_TODAY), { amountCents: 30000, accountId: chk.id, date: '2026-11-20' });
    expect(ui.getByTestId('afford-headline')).toHaveTextContent(expected.headline);
  });
  it('the existing Can I afford → What-if handoff is unchanged (the purchase is added and calculated, as before)', async () => {
    const ui = await render(app('d1'));
    await askQ(ui, 'Can I afford $300 on Nov 20 from Everyday Checking?');
    await act(async () => { fireEvent.press(ui.getByTestId('ask-handoff-afford')); });
    await settle();
    await act(async () => { fireEvent.press(ui.getByTestId('afford-whatif')); });
    await settle();
    expect(mockRoute.path).toBe('/what-if');
    expect(ui.queryByTestId('whatif-form')).toBeNull();
    expect(ui.getByText('Changes (1)')).toBeTruthy();
    expect(mockSimulate).toHaveBeenCalled();
  });
});

describe('pending handoffs: checked, one-time, workspace-scoped', () => {
  let api: ReturnType<typeof useHandoffs> = null;
  function Grab() { api = useHandoffs(); const [, set] = useState(0); void set; return <Text>grab</Text>; }
  const pending = (over: Partial<PendingHandoff> = {}): PendingHandoff => ({ handoff: { kind: 'afford', amountCents: 500 }, asOf: { today: SAMPLE_TODAY, revision: mockStore.currentRevision }, ...over });

  it('a stale revision, another day or an invalid account is refused; a valid one is kept once', async () => {
    await render(app('api', <Grab />));
    expect(api!.start(pending({ asOf: { today: SAMPLE_TODAY, revision: 'older' } }))).toEqual({ ok: false, reason: 'stale' });
    expect(api!.start(pending({ asOf: { today: '2026-11-12', revision: mockStore.currentRevision } }))).toEqual({ ok: false, reason: 'stale' });
    expect(api!.start(pending({ handoff: { kind: 'afford', accountId: 'acct_missing' } }))).toEqual({ ok: false, reason: 'invalid' });
    expect(api!.start(pending({ handoff: { kind: 'what_if', edit: { id: 'x', kind: 'skip', recurringId: 'rec_missing', originalDate: '2026-12-01' } } }))).toEqual({ ok: false, reason: 'invalid' });
    expect(api!.peek('afford')).toBeNull(); // nothing was kept
    expect(api!.start(pending()).ok).toBe(true);
    expect(api!.peek('capture')).toBeNull(); // another screen can't take it
    expect(api!.peek('afford')).toEqual({ kind: 'afford', amountCents: 500 });
    api!.consume();
    expect(api!.peek('afford')).toBeNull(); // one-time
  });

  it('a change to the workspace drops a pending handoff', async () => {
    const ui = await render(app('rev', <Grab />));
    expect(api!.start(pending()).ok).toBe(true);
    const acct = mockStore.data.accounts.find((a) => a.name === 'Everyday Checking')!;
    await act(async () => { await mockStore.apply(addTransaction(mockStore.ctx(SAMPLE_NOW, SAMPLE_TODAY), { accountId: acct.id, date: SAMPLE_TODAY, amountCents: 100, kind: 'expense', merchant: 'Bakery', categoryId: null }).ops); });
    snapshot = JSON.stringify(mockStore.data); // this test changes the data on purpose
    expect(api!.peek('afford')).toBeNull();
    void ui;
  });

  it('lock, workspace replacement, demo exit and restart drop a pending handoff (it lives in the AskSession)', async () => {
    const ui = await render(app('life', <Grab />));
    expect(api!.start(pending()).ok).toBe(true);
    // lock: the Gate shows the lock screen instead of the unlocked app, then the unlocked app again
    await act(async () => { ui.rerender(<ThemeProvider preference="light" key="life"><></></ThemeProvider>); });
    await act(async () => { ui.rerender(app('life', <Grab />)); });
    expect(api!.peek('afford')).toBeNull();
    // a replaced workspace (restore, demo start/exit): a new store, a new AskSession
    expect(api!.start(pending()).ok).toBe(true);
    const previous = mockStore;
    mockStore = await sampleStore();
    await act(async () => { ui.rerender(app('life', <Grab />)); });
    expect(api!.peek('afford')).toBeNull();
    mockStore = previous;
    snapshot = JSON.stringify(mockStore.data);
  }, 120_000);

  it('no storage, network or logging in the handoff code; navigation carries only the screen name', () => {
    for (const f of ['../src/state/ask.tsx', '../app/ask.tsx']) {
      const src = readFileSync(join(__dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect([f, /AsyncStorage|SecureStore|expo-sqlite|FileSystem|fetch\(|console\.|params:|\?q=/.test(src)]).toEqual([f, false]);
    }
    void formatCents;
  });
});
