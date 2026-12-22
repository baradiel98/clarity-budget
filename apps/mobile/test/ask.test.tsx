import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { ask, BASIS_LABEL, HISTORY_NONE, HISTORY_CHANGE_EXAMPLES, lineText, type AnswerResponse } from '@clarity/ask';
import { addTransaction, buildDemoWorkspace, MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createNobleProvider } from '@clarity/security/noble';
import { lookScheme } from '@clarity/design-system';
import { formatCents, formatShortDate, TABLES } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
// persistence that Ask must never use: any call fails the test
jest.mock('expo-secure-store', () => ({ setItemAsync: jest.fn(), getItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
// A real encrypted store (in memory) behind the session hooks, as in the app (not demo mode unless set).
let mockStore: WorkspaceStore;
let mockDemo = false;
let mockToday = '2026-11-13';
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

import AskScreen, { ASK_PRIVACY_MOBILE } from '../app/ask';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { AskSession, workspaceKey } from '../src/state/ask';
import { InsightsProvider } from '../src/state/insights';
import { ThemeProvider } from '../src/ui/theme';
import { SAMPLE_NOW, SAMPLE_TODAY, HOME_SAMPLE as X } from '../../../packages/data/test/fixtures/home-sample-nov13';

/** Phase 27: Daybreak, the default colour. */
const light = lookScheme('daybreak', 'light'), dark = lookScheme('daybreak', 'dim');

/**
 * Phase 7C: the mobile Ask screen in Node (React Native Testing Library) with a real encrypted store in memory.
 * Not a simulator or a device: layout is checked separately in a react-native-web build (see docs/ask.md).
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
const tree = (k = 'a', scheme: 'light' | 'dark' = 'light') => <ThemeProvider preference={scheme} key={k}><InsightsProvider><AskSession><AskScreen /></AskSession></InsightsProvider></ThemeProvider>;
async function show(k = 'a', scheme: 'light' | 'dark' = 'light') { return render(tree(k, scheme)); }
type UI = Awaited<ReturnType<typeof show>>;
async function askQ(ui: UI, q: string) {
  const n = ui.queryAllByTestId('ask-entry').length;
  await act(async () => { fireEvent.changeText(ui.getByTestId('ask-input'), q); });
  await act(async () => { fireEvent(ui.getByTestId('ask-input'), 'submitEditing'); });
  expect(ui.queryAllByTestId('ask-entry')).toHaveLength(n + 1);
  return ui.getAllByTestId('ask-entry')[0]!; // newest first
}
/** The rendered text of an element (all nested strings). */
const textOf = (el: { children: unknown[] }): string => el.children.map((c) => (typeof c === 'string' ? c : textOf(c as { children: unknown[] }))).join('');
const ctxNow = () => ({ data: mockStore.data, today: mockToday, now: Date.now(), revision: mockStore.currentRevision, demo: mockDemo });
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
const fetchSpy = jest.fn();

beforeAll(async () => {
  mockStore = await sampleStore();
  (globalThis as { fetch?: unknown }).fetch = fetchSpy;
}, 120_000);
beforeEach(() => { mockToday = SAMPLE_TODAY; mockDemo = false; announce.mockClear(); (router.push as jest.Mock).mockClear(); });
afterAll(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  for (const f of [SecureStore.setItemAsync, SecureStore.getItemAsync, SecureStore.deleteItemAsync]) expect(f).not.toHaveBeenCalled();
});

describe('Ask on mobile: the same answers as the web screen', () => {
  it('Safe to Spend matches Home and the web (shared Nov 13 sample fixture); figures show currency, basis and date; announced', async () => {
    const ui = await show();
    expect(ui.getByTestId('ask-privacy')).toHaveTextContent(ASK_PRIVACY_MOBILE);
    const e = await askQ(ui, 'What is my Safe to Spend?');
    expect(within(e).getByTestId('ask-headline')).toHaveTextContent(`Safe to Spend is ${X.safeToSpend} through Dec 31.`);
    const expected = ask('What is my Safe to Spend?', ctxNow()) as AnswerResponse;
    const facts = within(e).getAllByTestId('ask-fact');
    expect(facts).toHaveLength(expected.facts.length);
    expected.facts.forEach((f, i) => {
      expect(within(facts[i]!).getByTestId('ask-fact-amount')).toHaveTextContent(formatCents(f.cents, f.currency));
      expect(within(facts[i]!).getByTestId('ask-fact-currency')).toHaveTextContent('USD');
      expect(within(facts[i]!).getByTestId('ask-basis')).toHaveTextContent(BASIS_LABEL[f.basis]);
      expect(within(facts[i]!).getByTestId('ask-fact-date')).toHaveTextContent(f.date ? formatShortDate(f.date) : 'No date');
    });
    expect(within(facts[0]!).getByTestId('ask-basis')).toHaveTextContent('Projection');
    expect(announce).toHaveBeenLastCalledWith(`Answer: Safe to Spend is ${X.safeToSpend} through Dec 31.`);
    // "Why this number?" opens the existing explanation screen
    fireEvent.press(within(e).getByTestId('ask-action-open_explain'));
    expect(router.push).toHaveBeenCalledWith('/explain');
  }, 60_000);

  it('every supported question type answers through the shared functions, exactly as ask() does', async () => {
    const ui = await show();
    const qs = ['What is my balance?', 'What was my balance on Nov 1?', 'How much will I have on Dec 15?', 'How much will I have at the end of the month?', 'What is my lowest projected balance?',
      'What bills are due this week?', 'Why is Dec 1 so low?', 'Can I afford $300 on Friday from Everyday Checking?', 'How much did I spend last month?', 'Spending by category last month',
      'Compare spending in October with September', 'How is my budget this month?', 'Show transactions in Groceries this month', 'What were my largest purchases last month?', 'When is Rent due?',
      'What repeated payments do I have?', 'Any spending changes?', 'Is there any unusual activity?', 'Do I have any duplicate charges?', 'What if I skip Rent?', 'Do I need a backup?',
      // Phase 8C
      'What is my biggest expense category this month?', 'What are my subscriptions?', 'Will I run out of money?', 'How much do I owe on my Visa Card?'];
    for (const q of qs) {
      const e = await askQ(ui, q);
      const expected = ask(q, ctxNow());
      expect([q, expected.type]).toEqual([q, 'answer']);
      expect([q, within(e).queryAllByTestId('ask-type-answer').length]).toEqual([q, 1]);
      const r = expected as AnswerResponse;
      const amounts = r.facts.length <= 8 ? within(e).queryAllByTestId('ask-fact-amount').map((x) => x.props.children) : null;
      if (amounts) expect([q, amounts]).toEqual([q, r.facts.map((f) => formatCents(f.cents, f.currency))]);
    }
  }, 120_000);
});

describe('Phase 8C on mobile: the same answers as the shared functions', () => {
  it('biggest category, subscriptions, run out, card owed: headline and lines exactly as ask() renders them; a change question is not answered with the breakdown', async () => {
    const ui = await show('p8c');
    for (const q of ['What is my biggest expense category this month?', 'What are my subscriptions?', 'Will I run out of money?', 'How much do I owe on my Visa Card?']) {
      const e = await askQ(ui, q);
      const r = ask(q, ctxNow()) as AnswerResponse;
      expect([q, textOf(within(e).getByTestId('ask-headline'))]).toEqual([q, lineText(r.headline, r.facts)]);
    }
    expect(textOf(within(await askQ(ui, 'What is my biggest expense category this month?')).getByTestId('ask-headline'))).toBe('Your biggest spending category in November 2026 is Rent & mortgage: $1,450.00.');
    const h = await askQ(ui, 'Why did my Safe to Spend change?');
    expect(within(h).queryAllByTestId('ask-answer')).toHaveLength(0);
    expect(within(h).getByTestId('ask-unsupported')).toHaveTextContent(HISTORY_NONE); // Phase 8E: no saved figure yet
    expect(within(h).getAllByTestId('ask-example').map((x) => textOf(x))).toEqual(HISTORY_CHANGE_EXAMPLES);
  }, 120_000);
});

describe('response types', () => {
  it('clarification: options are easy to pick and answer that complete question', async () => {
    const ui = await show();
    const c = await askQ(ui, 'How much did I spend recently?');
    expect(within(c).getByTestId('ask-type-clarify')).toHaveTextContent('“recently” isn’t a period Clarity can turn into dates.', { exact: false });
    expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('Clarity needs more detail'));
    const last = within(c).getAllByTestId('ask-option').find((o) => within(o).queryByText('Last month'))!;
    await act(async () => { fireEvent.press(last); });
    const chosen = ui.getAllByTestId('ask-entry')[0]!;
    expect(within(chosen).getByTestId('ask-choice')).toHaveTextContent('Your choice: Last month');
    expect(within(chosen).getByTestId('ask-headline')).toHaveTextContent('Spending in October 2026', { exact: false });
  });

  it('unsupported, advice and Capture handoff: shown as such; nothing is recorded; Open Capture opens Capture', async () => {
    const ui = await show();
    const before = mockStore.data.transactions.length;
    const u = await askQ(ui, 'tell me a joke');
    expect(within(u).getByTestId('ask-unsupported')).toHaveTextContent('Clarity can’t answer that yet.', { exact: false });
    expect(within(u).getAllByTestId('ask-example').length).toBeGreaterThan(0);
    const cap = await askQ(ui, 'I spent $45 at Walmart yesterday');
    expect(within(cap).getByTestId('ask-capture')).toBeTruthy();
    expect(cap).toHaveTextContent('Nothing was recorded. Ask Clarity never adds or changes transactions.', { exact: false });
    expect(within(cap).queryAllByTestId('ask-fact')).toHaveLength(0);
    // Phase 7D: the plain link became "Open Capture", which carries the sentence (tested in ask-handoff.test.tsx)
    fireEvent.press(within(cap).getByTestId('ask-handoff-capture'));
    expect(router.push).toHaveBeenCalledWith('/capture');
    expect(mockStore.data.transactions.length).toBe(before);
  });

  it('What-if: “Hypothetical. Nothing was saved.”, What-if basis; the stored data is unchanged; no 7D handoff buttons', async () => {
    const ui = await show();
    const before = JSON.stringify(mockStore.data);
    const w = await askQ(ui, 'What if I spend $300 today from Everyday Checking?');
    expect(within(w).getByTestId('ask-whatif')).toHaveTextContent('What-ifHypothetical. Nothing was saved.');
    expect(within(w).getByTestId('ask-headline')).toHaveTextContent(`instead of ${X.safeToSpend}. Nothing was saved.`, { exact: false });
    const hyp = within(w).getAllByTestId('ask-fact').find((f) => within(f).queryByText('Safe to Spend in this What-if'))!;
    expect(within(hyp).getByTestId('ask-basis')).toHaveTextContent('What-if');
    expect(within(w).queryByTestId('ask-action-open_what_if')).toBeNull();
    expect(within(w).queryByTestId('ask-action-open_afford')).toBeNull();
    expect(JSON.stringify(mockStore.data)).toBe(before);
  });

  it('records: collapsed behind “Show records”, expandable, long lists capped with a count; none when there are none', async () => {
    const ui = await show();
    const e = await askQ(ui, 'Show transactions last month');
    const toggle = within(e).getByTestId('ask-records');
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(within(e).queryAllByTestId('ask-record')).toHaveLength(0);
    await act(async () => { fireEvent.press(toggle); });
    expect(within(e).getByTestId('ask-records').props.accessibilityState).toEqual({ expanded: true });
    const n = within(e).getAllByTestId('ask-record').length;
    expect(n).toBeGreaterThan(0);
    expect(toggle).toHaveTextContent(`Show records (${n})`);
    const b = await askQ(ui, 'Do I need a backup?');
    expect(within(b).queryByTestId('ask-records')).toBeNull();
    expect(within(b).queryByTestId('ask-figures')).toBeNull();
  });

  it('each question stands alone: a follow-up reference is not read as part of the previous question', async () => {
    const ui = await show();
    await askQ(ui, 'How much did I spend last month?');
    const f = await askQ(ui, 'And the month before?');
    expect(within(f).queryAllByTestId('ask-type-answer')).toHaveLength(0);
  });
});

describe('out of date answers', () => {
  it('after the data changes: marked, struck through, never recalculated; “Ask again” adds a new entry', async () => {
    const ui = await show('stale');
    const e = await askQ(ui, 'How much did I spend this month?');
    const head = () => textOf(within(ui.getAllByTestId('ask-entry').at(-1)!).getByTestId('ask-headline'));
    const h0 = textOf(within(e).getByTestId('ask-headline'));
    expect(within(e).queryByTestId('ask-stale')).toBeNull();
    const acct = mockStore.data.accounts.find((a) => a.name === 'Everyday Checking')!;
    await act(async () => { await mockStore.apply(addTransaction(mockStore.ctx(SAMPLE_NOW, SAMPLE_TODAY), { accountId: acct.id, date: SAMPLE_TODAY, amountCents: 2500, kind: 'expense', merchant: 'Bakery', categoryId: null }).ops); });
    const old = ui.getAllByTestId('ask-entry')[0]!;
    expect(within(old).getByTestId('ask-stale')).toHaveTextContent('Your data has changed since this answer was calculated', { exact: false });
    expect(within(old).getByTestId('ask-stale').props.accessibilityRole).toBe('alert');
    expect(head()).toBe(h0); // the original answer is unchanged
    await act(async () => { fireEvent.press(within(old).getByTestId('ask-again')); });
    expect(ui.getAllByTestId('ask-entry')).toHaveLength(2);
    expect(within(ui.getAllByTestId('ask-entry')[0]!).queryByTestId('ask-stale')).toBeNull();
    expect(textOf(within(ui.getAllByTestId('ask-entry')[0]!).getByTestId('ask-headline'))).not.toBe(h0);
  }, 60_000);

  it('after the day rolls over: marked with the date message', async () => {
    const ui = await show('day');
    await askQ(ui, 'What is my Safe to Spend?');
    mockToday = '2026-11-14';
    await act(async () => { ui.rerender(tree('day')); });
    expect(within(ui.getAllByTestId('ask-entry')[0]!).getByTestId('ask-stale')).toHaveTextContent('The date has changed since this answer was calculated', { exact: false });
  });
});

describe('session-only history', () => {
  it('a lock unmounts the unlocked app: history is gone on the next unlock (and on an app restart: nothing is stored)', async () => {
    const ui = await show('lock');
    await askQ(ui, 'What is my Safe to Spend?');
    // the Gate in app/_layout.tsx shows the lock screen instead of the unlocked app, then the unlocked app again
    await act(async () => { ui.rerender(<ThemeProvider preference="light" key="lock"><></></ThemeProvider>); });
    expect(ui.queryAllByTestId('ask-entry')).toHaveLength(0);
    await act(async () => { ui.rerender(tree('lock')); });
    expect(ui.getByTestId('ask-input')).toBeTruthy();
    expect(ui.queryAllByTestId('ask-entry')).toHaveLength(0);
  });

  it('a replaced workspace (restore, demo start or exit) starts an empty history', async () => {
    const ui = await show('restore');
    await askQ(ui, 'What is my Safe to Spend?');
    const previous = mockStore;
    mockStore = await sampleStore(); // a different store, as after a restore
    await act(async () => { ui.rerender(tree('restore')); });
    expect(ui.queryAllByTestId('ask-entry')).toHaveLength(0);
    expect(workspaceKey(mockStore)).not.toBe(workspaceKey(previous));
    expect(workspaceKey(mockStore)).toBe(workspaceKey(mockStore));
  }, 120_000);

  it('the layout mounts AskSession inside the unlocked app only, around the screens', () => {
    const layout = readFileSync(join(__dirname, '../app/_layout.tsx'), 'utf8');
    const unlocked = layout.slice(layout.indexOf('function Unlocked()'), layout.indexOf('function Chrome('));
    expect(unlocked).toMatch(/<AskSession>\s*<Stack[\s\S]*<Stack\.Screen name="ask" \/>[\s\S]*<\/Stack>\s*<\/AskSession>/);
    expect(layout.slice(0, layout.indexOf('function Unlocked()'))).not.toContain('<AskSession');
  });

  it('no storage, network or logging in the Ask screen and its state', () => {
    for (const f of ['../app/ask.tsx', '../src/state/ask.tsx']) {
      const src = readFileSync(join(__dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // code only, not the comments that name what isn't used
      expect([f, /AsyncStorage|SecureStore|expo-sqlite|SQLite|expo-file-system|FileSystem|fetch\(|XMLHttpRequest|WebSocket|console\./.test(src)]).toEqual([f, false]);
    }
  });
});

describe('input, accessibility and themes', () => {
  it('the typed question stays while choosing a suggestion; Send submits and clears; labels and headers for screen readers', async () => {
    const ui = await show();
    const input = ui.getByTestId('ask-input');
    expect(input.props.accessibilityLabel).toBe('Your question');
    expect(input.props.returnKeyType).toBe('send');
    expect(ui.getByTestId('ask-submit').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => { fireEvent.changeText(input, 'How much did I spend at'); });
    await act(async () => { fireEvent.press(ui.getAllByTestId('ask-suggestion')[0]!); });
    expect(ui.getByTestId('ask-input').props.value).toBe('How much did I spend at');
    await act(async () => { fireEvent.changeText(ui.getByTestId('ask-input'), 'What bills are due this week?'); });
    await act(async () => { fireEvent.press(ui.getByTestId('ask-submit')); });
    expect(ui.getByTestId('ask-input').props.value).toBe('');
    expect(ui.getAllByTestId('ask-entry')).toHaveLength(2);
    expect(ui.getAllByTestId('ask-question').every((q) => q.props.accessibilityRole === 'header')).toBe(true);
    expect(ui.getAllByTestId('ask-suggestion').every((s) => s.props.accessibilityRole === 'button')).toBe(true);
    // Clear answers empties the list and is announced
    await act(async () => { fireEvent.press(ui.getByTestId('ask-clear')); });
    expect(ui.queryAllByTestId('ask-entry')).toHaveLength(0);
    expect(announce).toHaveBeenLastCalledWith('Answers cleared.');
  });

  for (const [scheme, c] of [['light', light], ['dark', dark]] as const) {
    it(`${scheme} theme uses the design-system surface`, async () => {
      const ui = await show(scheme, scheme);
      const e = await askQ(ui, 'What is my Safe to Spend?');
      expect(StyleSheet.flatten(e.props.style).backgroundColor).toBe(c.surface);
    });
  }
});
