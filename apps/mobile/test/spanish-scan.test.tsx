import { act, fireEvent, render } from '@testing-library/react-native';
import { buildDemoWorkspace, type Ctx, type Op } from '@clarity/data';
import { setLocale, TERMS, type WorkspaceData } from '@clarity/shared';
import type { ComponentType, ReactNode } from 'react';
import { englishWords } from '../../web/e2e/spanishWords';

jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 0, routes: ROUTES }, navigateToTab: jest.fn() });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), replace: jest.fn() }, Tabs, Stack: { Screen: () => null }, useLocalSearchParams: () => mockParams, usePreventRemove: jest.fn() };
});
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply } = require('@clarity/data');
  const { localizeWorkspace: mockLocalize } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  const store = { get data() { return mockData; }, undo: jest.fn(), onWorkspaceEvent: () => () => undefined, revision: () => 1 };
  const session = { today: '2026-11-13', phase: { kind: 'ready', demo: false, store }, biometric: { enabled: false, available: true, label: 'Face ID' }, lock: jest.fn(), wipe: jest.fn(), appActive: true, locking: false };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockLocalize(mockData)), // as the real useData: names shown in the current language
    useSession: () => session,
    useStore: () => ({ store, demo: false }),
    useWorkspaceRevision: () => 'r1',
    useRun: () => async (fn: (ctx: Ctx) => Op[]) => {
      mockData = mockApply(mockData, fn({ data: mockData, now: Date.UTC(2026, 10, 13, 12), today: '2026-11-13', newId: (p: string) => `${p}_1` }));
      mockListeners.forEach((l) => l());
      return { ok: true };
    },
  };
});

import Home from '../app/(tabs)/index';
import Transactions from '../app/(tabs)/transactions';
import BudgetScreen from '../app/(tabs)/budget';
import Planning from '../app/(tabs)/planning';
import Reports from '../app/(tabs)/reports';
import Settings from '../app/(tabs)/settings';
import TabsLayout from '../app/(tabs)/_layout';
import Add from '../app/add';
import TransactionScreen from '../app/transaction';
import { openTx, setAddPrefill } from '../src/state/nav';
import Afford from '../app/afford';
import Ask from '../app/ask';
import Balance from '../app/balance';
import CaptureScreen from '../app/capture';
import Explain from '../app/explain';
import Holding from '../app/holding';
import ImportScreen from '../app/import';
import Insights from '../app/insights';
import NetWorth from '../app/net-worth';
import Recurring from '../app/recurring';
import ToReview from '../app/to-review';
import WhatIf from '../app/what-if';
import Accounts from '../app/manage/accounts';
import Archive from '../app/manage/archive';
import Backup from '../app/manage/backup';
import Categories from '../app/manage/categories';
import Household from '../app/manage/household';
import Imports from '../app/manage/imports';
import Preferences from '../app/manage/preferences';
import Privacy from '../app/manage/privacy';
import Security from '../app/manage/security';
import { Welcome } from '../src/features/Welcome';
import { Onboarding, RecoveryKeyView } from '../src/features/Onboarding';
import { LockScreen } from '../src/features/Lock';
import { AskSession } from '../src/state/ask';
import { InsightsProvider } from '../src/state/insights';
import { ToastProvider } from '../src/ui/Toast';

/**
 * Phase 20b (owner: "make sure every single part is spanish, I saw some parts in spanglish"), mobile half of the web
 * crawler in apps/web/e2e/phase20b.spec.ts: every screen is rendered in Spanish with the sample data (built in Spanish,
 * as the app does), and every text and accessibility label, hint and placeholder in the tree, hidden ones included, is
 * checked with the same English word list. Component tests in Node, not a simulator or a device.
 */
const texts = (node: unknown, out: string[] = []): string[] => {
  if (node == null || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out; }
  if (Array.isArray(node)) { node.forEach((n) => texts(n, out)); return out; }
  const n = node as { props?: Record<string, unknown>; children?: unknown };
  for (const k of ['accessibilityLabel', 'accessibilityHint', 'placeholder', 'aria-label']) {
    const v = n.props?.[k];
    if (typeof v === 'string' && v.trim()) out.push(v);
  }
  texts(n.children, out);
  return out;
};
/** Text nodes are split into pieces by React; join each element's direct strings so words aren't cut. */
const ALLOW = /^(Clarity|Clarity Capture|English|Español|Face ID|Touch ID|CSV|Excel|PDF|OFX\/QFX|iCloud Drive|Google Drive|AES-256-GCM|Argon2id|Expo Go|iPhone|Android|Keychain \/ Keystore)$/;

/** English words in everything a person can see or hear on the rendered screen. */
const englishIn = (ui: { toJSON: () => unknown }) => texts(ui.toJSON()).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t && !ALLOW.test(t))
  .map((t) => ({ t, w: englishWords(t) })).filter((x) => x.w.length);

/** Every way to open an explanation: a visible "Why this number?" link or a button whose label starts with it. */
const whyButtons = (ui: ReturnType<typeof render> extends Promise<infer R> ? R : never) => {
  const re = new RegExp(`^${TERMS.whyThisNumber.replace(/[?¿.*+()[\]{}|^$\\]/g, '\\$&')}`);
  return [...ui.queryAllByText(TERMS.whyThisNumber), ...ui.queryAllByLabelText(re)];
};

const Wrap = ({ children }: { children: ReactNode }) => <ToastProvider><InsightsProvider><AskSession>{children}</AskSession></InsightsProvider></ToastProvider>;

beforeEach(async () => {
  await act(() => setLocale('es'));
  mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12));
  mockParams = {};
});
afterAll(() => act(() => setLocale('en')));

const SCREENS: [string, ComponentType, Record<string, string>?][] = [
  ['Home', Home], ['Transactions', Transactions], ['Budget', BudgetScreen], ['Planning', Planning], ['Reports', Reports],
  ['Settings', Settings], ['Tab bar', TabsLayout], ['Add', Add], ['Afford', Afford], ['Ask', Ask], ['Balance by day', Balance],
  ['Capture', CaptureScreen], ['Import', ImportScreen], ['Insights', Insights], ['Net worth', NetWorth],
  ['Recurring', Recurring], ['What-if', WhatIf], ['To review', ToReview], ['Accounts', Accounts], ['Backup', Backup], ['Categories', Categories],
  ['Household', Household], ['Import history', Imports], ['Preferences', Preferences], ['Privacy', Privacy], ['Security', Security],
  ['Welcome', Welcome], ['Onboarding', Onboarding], ['Lock', LockScreen],
  ['Holding (new asset)', Holding, { kind: 'asset' }],
];

jest.setTimeout(30000);

describe('every mobile screen in Spanish', () => {
  it.each(SCREENS)('%s has no English words', async (_name, Screen, params = {}) => { // a default keeps fn.length at 2, so jest doesn't wait for a done callback
    mockParams = params;
    const ui = await render(<Wrap><Screen /></Wrap>);
    await act(async () => { await Promise.resolve(); });
    expect(englishIn(ui)).toEqual([]);
    expect(texts(ui.toJSON()).join(' ').length).toBeGreaterThan(20); // the screen really rendered
  });

  it('Phase 30: the full Add form, every Quick add option and the open pace line have no English words', async () => {
    setAddPrefill({ kind: 'expense', notes: 'x' });
    const full = await render(<Wrap><Add /></Wrap>);
    expect(full.queryByTestId('quick-add')).toBeNull();
    expect(englishIn(full)).toEqual([]);
    await full.unmount();
    const ui = await render(<Wrap><Add /></Wrap>);
    expect(ui.getByTestId('quick-add')).toBeTruthy();
    for (const id of ['qa-account', 'qa-date', 'qa-notes', 'qa-cat-all']) { await act(async () => { await fireEvent.press(ui.getByTestId(id)); }); expect(englishIn(ui)).toEqual([]); }
    await ui.unmount();
    const home = await render(<Wrap><Home /></Wrap>);
    await act(async () => { await fireEvent.press(home.getByTestId('pace-head')); });
    expect(home.getByTestId('pace-body')).toBeTruthy();
    expect(englishIn(home)).toEqual([]);
  });

  it('Phase 51: the transaction page has no English words, for every kind of transaction', async () => {
    const one = (f: (t: WorkspaceData['transactions'][number]) => boolean) => mockData.transactions.find(f)!;
    const spent = one((t) => t.kind === 'expense' && !!t.categoryId && !t.splits?.length);
    const [a, b] = mockData.categories.filter((c) => c.id !== spent.categoryId);
    const extra = [
      { ...spent, id: 'x_split', categoryId: null, splits: [{ categoryId: a!.id, amountCents: -100 }, { categoryId: b!.id, amountCents: spent.amountCents + 100 }] },
      { ...spent, id: 'x_adjust', kind: 'adjustment' as const, categoryId: null, merchant: '', adjustmentReason: 'Diferencia' },
      { ...spent, id: 'x_from', kind: 'transfer' as const, categoryId: null, merchant: '', transferGroupId: 'x_g', accountId: mockData.accounts[0]!.id, amountCents: -900 },
      { ...spent, id: 'x_to', kind: 'transfer' as const, categoryId: null, merchant: '', transferGroupId: 'x_g', accountId: mockData.accounts[1]!.id, amountCents: 900 },
      { ...spent, id: 'x_refund', kind: 'refund' as const, amountCents: 500 },
      { ...spent, id: 'x_none', categoryId: null, merchant: '', notes: 'Con recibo', date: '2026-11-30', status: 'pending' as const },
    ];
    mockData = { ...mockData, transactions: [...mockData.transactions, ...extra] };
    for (const id of [spent.id, one((t) => t.kind === 'income').id, ...extra.map((t) => t.id), 'gone']) {
      openTx(id);
      const ui = await render(<Wrap><TransactionScreen /></Wrap>);
      expect(ui.queryByTestId(id === 'gone' ? 'tx-gone' : 'tx-amount')).toBeTruthy();
      expect(englishIn(ui)).toEqual([]);
      const before = ui.queryByTestId('tx-before');
      if (before) { await act(async () => { fireEvent.press(before); }); expect(ui.getByTestId('merchant-history')).toBeTruthy(); expect(englishIn(ui)).toEqual([]); }
      await ui.unmount();
    }
  });

  it('To review with rows waiting (a category open), and its line on Home and Transactions, have no English words', async () => {
    const mark = (id: string, categoryReview: 'memory' | 'rule' | 'none') => (t: WorkspaceData['transactions'][number]) => (t.id === id ? { ...t, ...(categoryReview === 'none' ? { categoryId: null } : {}), provenance: { source: 'import' as const, categoryReview } } : t);
    const [a, b, z] = mockData.transactions.filter((t) => t.kind === 'expense' && !t.splits?.length);
    mockData = { ...mockData, transactions: mockData.transactions.map(mark(a!.id, 'rule')).map(mark(b!.id, 'memory')).map(mark(z!.id, 'none')) };
    for (const Screen of [ToReview, Home, Transactions]) {
      const ui = await render(<Wrap><Screen /></Wrap>);
      expect(texts(ui.toJSON()).join(' ')).toMatch(/3 movimientos importados por revisar|Por revisar/);
      if (Screen === ToReview) {
        expect(ui.getAllByTestId('review-row')).toHaveLength(3);
        await act(async () => { await fireEvent.press(ui.getAllByTestId('review-category')[0]!); });
      }
      expect(englishIn(ui)).toEqual([]);
      await ui.unmount();
    }
  });

  it('the archive review and the recovery key screen have no English words', async () => {
    const acct = mockData.accounts.find((a) => a.type === 'checking')!;
    mockParams = { id: acct.id };
    for (const el of [<Archive key="a" />, <RecoveryKeyView key="r" recoveryKey="ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789" onDone={jest.fn()} />]) {
      const ui = await render(<Wrap>{el}</Wrap>);
      expect(englishIn(ui)).toEqual([]);
      expect(texts(ui.toJSON()).join(' ').length).toBeGreaterThan(20);
      await ui.unmount();
    }
  });

  it.each([['Home', Home], ['Planning', Planning]] as [string, ComponentType][])('every Why this number? on %s opens an explanation with no English words', async (_name, Screen) => {
    const first = await render(<Wrap><Screen /></Wrap>);
    const count = whyButtons(first).length;
    await first.unmount();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const screen = await render(<Wrap><Screen /></Wrap>);
      await act(async () => { await fireEvent.press(whyButtons(screen)[i]!); }); // sets the explanation the Explain screen shows
      await screen.unmount();
      const ui = await render(<Wrap><Explain /></Wrap>);
      expect({ i, found: englishIn(ui) }).toEqual({ i, found: [] });
      expect(texts(ui.toJSON()).join(' ').length).toBeGreaterThan(20);
      await ui.unmount();
    }
  });

  it('Day details from the Planning ledger have no English words', async () => {
    const plan = await render(<Wrap><Planning /></Wrap>);
    const days = plan.getAllByTestId('tl-day');
    expect(days.length).toBeGreaterThan(0);
    await act(async () => { await fireEvent.press(days[0]!); });
    await plan.unmount();
    const ui = await render(<Wrap><Explain /></Wrap>);
    expect(englishIn(ui)).toEqual([]);
    expect(texts(ui.toJSON()).join(' ').length).toBeGreaterThan(20);
  });

  it('control: the same scan finds English on the English Home screen, so a pass above means something', async () => {
    await act(() => setLocale('en'));
    mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12));
    const ui = await render(<Wrap><Home /></Wrap>);
    expect(englishIn(ui).length).toBeGreaterThan(10);
  });
});
