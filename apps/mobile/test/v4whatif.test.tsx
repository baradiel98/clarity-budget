import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { addTransaction, applyOps, createAccount, createRecurring, defaultSettings, emptyWorkspace, simulate, whatIfRecordLabel, type Ctx, type ScenarioEdit } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockPrevent: { on: boolean; cb?: (o: { data: { action: unknown }; repeat: () => void }) => void } = { on: false };
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() }, Stack: { Screen: () => null },
  usePreventRemove: (on: boolean, cb: (o: { data: { action: unknown }; repeat: () => void }) => void) => { mockPrevent = { on, cb }; },
}));
const mockRun = jest.fn();
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-16', pendingRecoveryKey: null }),
  useRun: () => mockRun,
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import WhatIfScreen from '../app/what-if';
import { setWhatIfSeed, takeExplain } from '../src/state/nav';

/**
 * Visual V4 (layout) on mobile, same workspace as the Phase 5B.2 tests. Phase 5B.2 on mobile (component tests in Node; not a simulator or a device). Worked by hand: today Mon, Nov 16, 2026;
 * Checking $1,000.00 and Savings $500.00; Phone $65.00 on the 20th from Checking; no income, so the forecast runs to
 * Dec 31. Baseline Safe to Spend = $1,000.00 − $65.00 − $65.00 = $870.00.
 */
const TODAY = '2026-11-16';
const NOW = Date.UTC(2026, 10, 16, 10);
let seq = 0;
const ctx = (): Ctx => ({ data: mockData, now: NOW + ++seq, today: TODAY, newId: (p) => `${p}_${++seq}` });
let C = '', S = '', phone = '';
function setup() {
  mockData = emptyWorkspace(defaultSettings(NOW));
  const a = createAccount(ctx(), { name: 'Checking', type: 'checking', currentBalanceCents: 100000 }); mockData = applyOps(mockData, a.ops); C = a.account.id;
  const b = createAccount(ctx(), { name: 'Savings', type: 'savings', currentBalanceCents: 50000 }); mockData = applyOps(mockData, b.ops); S = b.account.id;
  const r = createRecurring(ctx(), { name: 'Phone', kind: 'bill', accountId: C, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 20, anchor: '2026-01-01' } as never, amount: { type: 'fixed', cents: 6500 } } as never);
  mockData = applyOps(mockData, r.ops); phone = r.item.id;
}
const text = (el: { props: { children?: unknown } } | undefined): string => {
  const walk = (n: unknown): string => (n === null || n === undefined || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(walk).join('') : typeof n === 'object' && 'props' in (n as object) ? walk((n as { props: { children?: unknown } }).props.children) : '');
  return walk(el?.props.children);
};
async function open() {
  const ui = await render(<WhatIfScreen />);
  await waitFor(() => expect(ui.getByTestId('whatif-baseline')).toBeTruthy());
  return ui;
}
async function add(ui: Awaited<ReturnType<typeof open>>, kind: string, fill: () => void | Promise<void>) {
  await act(async () => { fireEvent.press(ui.getByTestId('whatif-add')); });
  await act(async () => { fireEvent.press(ui.getByTestId(`whatif-kind-${kind}`)); });
  await act(async () => { await fill(); });
  await act(async () => { fireEvent.press(ui.getByTestId('whatif-save')); });
}
const allText = (ui: Awaited<ReturnType<typeof open>>) => JSON.stringify(ui.toJSON());

describe('What-if layout (mobile, Visual V4)', () => {
  beforeEach(() => { setup(); mockRun.mockClear(); });

  it('one quiet marker and no dashed outlines; Add a change is on the Changes card, above its contents', async () => {
    const ui = await open();
    const banner = ui.getByTestId('whatif-banner');
    const flat = (s: unknown) => Object.assign({}, ...([] as unknown[]).concat(s as never).flat(Infinity as 1).filter(Boolean) as object[]);
    expect(flat(banner.props.style).borderLeftWidth).toBe(3);
    const tree = allText(ui);
    expect(tree).not.toContain('dashed');
    expect(tree.indexOf('"whatif-add"')).toBeLessThan(tree.indexOf('"whatif-empty"'));
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '100'); });
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    const card = ui.getByTestId('whatif-card');
    expect(flat(card.props.style).borderLeftWidth).toBe(3);
    expect(allText(ui)).not.toContain('dashed');
  });

  it('a purchase that takes Checking below zero: warnings come before the days; negative what-if figures in red; nothing is recorded', async () => {
    const before = JSON.stringify(mockData);
    const ui = await open();
    // hand-worked: $1,000.00 − $1,200.00 = −$200.00 at the start of today
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '1200'); fireEvent.changeText(ui.getByTestId('whatif-label'), 'Laptop'); });
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    const tree = allText(ui);
    expect(tree).toContain('"whatif-warnings"');
    expect(tree.indexOf('"whatif-warnings"')).toBeLessThan(tree.indexOf('"whatif-day"'));
    expect(tree.indexOf('"whatif-row-sts"')).toBeLessThan(tree.indexOf('"whatif-warnings"'));
    expect(JSON.stringify(ui.getByTestId('whatif-today-start'))).toContain('−$200.00');
    const after = ui.getAllByTestId('whatif-day')[0]!;
    expect(JSON.stringify(after)).toContain('−$200.00');
    // the what-if money is drawn in the negative colour, the "Now" money isn't
    const dayAfter = within(after).getByTestId('after');
    const dayBefore = within(after).getByTestId('before');
    const colour = (v: unknown) => JSON.stringify(v).match(/"color":"(#[0-9A-Fa-f]{6})"/)?.[1];
    expect(colour(dayAfter)).toBeDefined();
    expect(colour(dayAfter)).not.toBe(colour(dayBefore));
    // every label still says what is hypothetical, in words
    expect(JSON.stringify(after)).toContain('With changes (What-if)');
    expect(JSON.stringify(mockData)).toBe(before);
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('each day offers both Day details, labelled with the date and the version for screen readers', async () => {
    const ui = await open();
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '50'); });
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    expect(ui.getAllByLabelText('Day details now: Mon, Nov 16').length).toBe(1);
    expect(ui.getAllByLabelText('Day details with these changes: Mon, Nov 16').length).toBe(1);
    await act(async () => { fireEvent.press(ui.getAllByTestId('whatif-day-details')[0]!); });
    expect(router.push).toHaveBeenCalledWith('/explain');
    expect(takeExplain()!.title.startsWith('What-if:')).toBe(true);
  });
});
