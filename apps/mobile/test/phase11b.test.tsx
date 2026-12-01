import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => jest.fn(async () => ({ ok: true })),
}));

import Planning from '../app/(tabs)/planning';
import { HomeView } from '../src/features/Home';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 11B (Budget First) on mobile: component tests in Node, not a simulator or a device.
 * Hand-checked values (sample data, Fri, Nov 13, 2026):
 *   Budgets: $960.00 budgeted, $239.25 spent → $720.75 left; 239.25 / 960 = 24.9% → 25% spent; 13 / 30 days = 43% of
 *   November gone. Five budgeted categories; Groceries $116.45 of $450.00 → $333.55 left.
 *   Bills and income in November: done Rent Nov 1 (−$1,450.00, Paid), Paycheck Nov 5 (+$1,860.00, Received),
 *   Streaming Nov 9 (−$15.49, Paid); to come Electricity, Paycheck, Phone, Card payment, Savings → 3 of 8 done.
 *   Cash over time (Planning): the forecast through Nov 30, lowest $2,779.83 on Nov 18.
 */
const actions = () => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });

describe('Home', () => {
  it('order: Safe to Spend, Budgets, Bills and income, Accounts, Recent; no runway, chart or This week', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    const json = JSON.stringify(ui.toJSON());
    const seq = ['sts-card', 'home-budget', 'checklist-count', 'accounts-card', 'recent'].map((id) => json.indexOf(`"testID":"${id}"`));
    expect(seq.every((v) => v > -1)).toBe(true);
    expect([...seq].sort((a, b) => a - b)).toEqual(seq);
    for (const id of ['runway-pic', 'week-total', 'week-spending']) expect(ui.queryByTestId(id, { includeHiddenElements: true })).toBeNull();
  });

  it('Budgets (Phase 12C): what is left, the pace chart and its sentence, a ring per budget with its remaining amount', async () => {
    const a = actions();
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={a} />);
    const g = ui.getByTestId('home-budget');
    expect(within(g).getByTestId('home-budget-left')).toHaveTextContent('$720.75', { exact: true });
    expect(g).toHaveTextContent('left of $960.00', { exact: false });
    // 239.25 / 960 = 25% spent; 13 / 30 = 43% of the month; even pace 416.00 − 239.25 = 176.75 under; October by the 13th 253.25
    expect(within(g).getByTestId('home-budget-pace').props.accessibilityLabel).toBe('25% of the budget spent, 43% of the month gone. $176.75 under an even pace. $14.00 less than October by the 13th.');
    expect(within(g).getByTestId('home-pace-line')).toHaveTextContent('$176.75 under an even pace. $14.00 less than October by the 13th.', { exact: true });
    const rows = within(g).getAllByTestId('home-budget-row');
    expect(rows).toHaveLength(5);
    const gro = rows.find((r) => r.props.accessibilityLabel.startsWith('Groceries'))!;
    expect(gro.props.accessibilityLabel).toBe('Groceries: $333.55 left, $116.45 of $450.00 spent');
    expect(gro).toHaveTextContent('$333.55left', { exact: true }); // a ring: what is left under it; the rest is in the spoken label
    await act(async () => { fireEvent.press(gro); });
    expect(a.open).toHaveBeenCalledWith('/budget');
  });

  it('Bills and income: 3 of 8 done; Done is folded and lists what was paid or received; Later is folded', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getByTestId('checklist-count')).toHaveTextContent('3 of 8 done', { exact: true });
    expect(ui.getAllByTestId('upcoming-row').map((r) => r.props.accessibilityLabel.split(',')[0])).toEqual(['Electricity', 'Paycheck', 'Phone', 'Card payment', 'Savings']);
    expect(ui.queryByTestId('checklist-done')).toBeNull();
    expect(ui.getByTestId('checklist-done-toggle')).toHaveTextContent('Done · 3', { exact: false });
    expect(ui.getByTestId('checklist-done-toggle').props.accessibilityState).toMatchObject({ expanded: false });
    await act(async () => { fireEvent.press(ui.getByTestId('checklist-done-toggle')); });
    const done = ui.getByTestId('checklist-done');
    expect(done).toHaveTextContent('RentSun, Nov 1 · Paid−$1,450.00PaycheckThu, Nov 5 · Received+$1,860.00StreamingMon, Nov 9 · Paid−$15.49', { exact: true });
    expect(ui.queryByTestId('upcoming-later')).toBeNull();
    expect(ui.getByTestId('upcoming-later-toggle').props.accessibilityState).toMatchObject({ expanded: false });
  });
});

describe('Planning', () => {
  it('Cash over time: the runway and the forecast chart (through Nov 30, lowest $2,779.83 on Nov 18)', async () => {
    const ui = await render(<ToastProvider><Planning /></ToastProvider>);
    const card = ui.getByTestId('cash-outlook');
    expect(card).toHaveTextContent('Cash over time', { exact: false });
    expect(within(card).getByTestId('runway-pic').props.accessibilityLabel).toBe('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
    await act(async () => { fireEvent(within(card).getByTestId('cash-chart'), 'layout', { nativeEvent: { layout: { width: 320, height: 120 } } }); });
    expect(within(card).getByLabelText('Projected cash through Nov 30. Lowest $2,779.83 on Nov 18.')).toBeTruthy();
    // it sits right after the Balance by day button, before everything else on Planning
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"testID":"plan-by-day"')).toBeLessThan(json.indexOf('"testID":"cash-outlook"'));
  });
});
