import { randomBytes } from 'node:crypto';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ask, lineText, type AnswerResponse } from '@clarity/ask';
import { addTransaction, MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';
import { TABLES } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock('expo-secure-store', () => ({ setItemAsync: jest.fn(), getItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
let mockStore: WorkspaceStore;
let mockToday = '2026-11-16';
let mockDemo = false;
jest.mock('../src/state/session', () => {
  const React = require('react');
  const sub = (cb: () => void) => mockStore.subscribe(cb);
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockStore.data),
    useSession: () => ({ today: mockToday, pendingRecoveryKey: null }),
    useStore: () => ({ store: mockStore, demo: mockDemo }),
    useWorkspaceRevision: () => React.useSyncExternalStore(sub, () => mockStore.currentRevision),
    useRun: () => async () => ({ ok: true }),
  };
});

import AskScreen from '../app/ask';
import { AskSession } from '../src/state/ask';
import { DailySnapshot } from '../src/state/dailySnapshot';
import { InsightsProvider } from '../src/state/insights';
import { ThemeProvider } from '../src/ui/theme';
import { askWorkspace } from '../../../packages/ask/test/fixture';

/**
 * Phase 8E on mobile (component tests in Node with a real encrypted store and the noble provider; not a device): the
 * day's Safe to Spend is saved when the unlocked app opens (once a day, never in sample data), survives lock → unlock,
 * and Ask compares with it exactly as the shared function does. Records: packages/ask/test/fixture.ts.
 */
jest.setTimeout(120_000); // unlocking with the passphrase runs the real key derivation
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const adapter = new MemoryAdapter('phone');
const PASS = 'correct horse battery';
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

beforeAll(async () => {
  const { store } = await WorkspaceStore.create(adapter, provider, PASS, { withRecoveryKey: false, now: Date.UTC(2026, 10, 16) });
  const d = askWorkspace();
  const ops: Op[] = [];
  for (const t of TABLES) if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: d.settings }); else for (const v of d[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  await store.apply(ops);
  mockStore = store;
}, 120_000);

describe('Safe to Spend saved once a day (mobile)', () => {
  it('saved when the app opens; not again the same day; never in sample data; kept through lock → unlock', async () => {
    mockDemo = true;
    let ui = await render(<DailySnapshot />); await settle(); await ui.unmount();
    expect(mockStore.data.stsSnapshots).toHaveLength(0);
    mockDemo = false;
    ui = await render(<DailySnapshot />); await settle(); await ui.unmount();
    expect(mockStore.data.stsSnapshots.map((s) => [s.day, s.cents])).toEqual([['2026-11-16', 81250]]);
    ui = await render(<DailySnapshot />); await settle(); await ui.unmount();
    expect(mockStore.data.stsSnapshots).toHaveLength(1);
    mockStore.lock();
    mockStore = await WorkspaceStore.unlock(adapter, provider, { passphrase: PASS });
    expect(mockStore.data.stsSnapshots.map((s) => s.day)).toEqual(['2026-11-16']);
  });

  it('the next day: a purchase recorded since is the change; the screen shows what the shared function says', async () => {
    mockToday = '2026-11-17';
    await mockStore.apply(addTransaction(mockStore.ctx(Date.UTC(2026, 10, 17, 9), '2026-11-17'), { kind: 'expense', accountId: 'chk', date: '2026-11-17', amountCents: 4000, merchant: 'Garage', categoryId: null }).ops);
    const ui = await render(<ThemeProvider preference="light"><InsightsProvider><AskSession><DailySnapshot /><AskScreen /></AskSession></InsightsProvider></ThemeProvider>);
    for (let i = 0; i < 50 && mockStore.data.stsSnapshots.length < 2; i++) await settle(); // the save is encrypted asynchronously
    expect(mockStore.data.stsSnapshots.map((s) => s.day)).toEqual(['2026-11-16', '2026-11-17']); // today's saved too
    await act(async () => { fireEvent.changeText(ui.getByTestId('ask-input'), 'What changed since yesterday?'); });
    await act(async () => { fireEvent(ui.getByTestId('ask-input'), 'submitEditing'); });
    const e = ui.getAllByTestId('ask-entry')[0]!;
    const r = ask('What changed since yesterday?', { data: mockStore.data, today: mockToday, now: Date.now(), revision: mockStore.currentRevision }) as AnswerResponse;
    expect(r.intent).toBe('sts_change');
    const text = (el: { children: unknown[] }): string => el.children.map((c) => (typeof c === 'string' ? c : text(c as { children: unknown[] }))).join('');
    expect(text(within(e).getByTestId('ask-headline'))).toBe(lineText(r.headline, r.facts));
    expect(lineText(r.headline, r.facts)).toMatch(/^Safe to Spend is \$40\.00 lower than on Mon, Nov 16 at \d{1,2}:\d\d [AP]M: \$772\.50 now, \$812\.50 then\.$/);
    expect(r.lines.map((l) => lineText(l, r.facts))).toEqual(['Recorded balances (actual, pending included): down $40.00.', 'Nov 17: Garage (recorded) −$40.00 · Everyday Checking', 'These changes add up to the difference.']);
    await ui.unmount();
  });
});
