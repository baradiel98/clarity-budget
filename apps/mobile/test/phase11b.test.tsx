import { StyleSheet } from 'react-native';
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
  it('order (Phase 23): Safe to Spend, Next up, Budgets, Your bank should show; no recent list, pace chart or This week', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    const json = JSON.stringify(ui.toJSON());
    const seq = ['sts-card', 'timeline', 'next-up', 'home-budget', 'bank-today', 'balance-details-toggle'].map((id) => json.indexOf(`"testID":"${id}"`));
    expect(seq.every((v) => v > -1)).toBe(true);
    expect([...seq].sort((a, b) => a - b)).toEqual(seq);
    for (const id of ['recent', 'home-budget-pace', 'week-total', 'week-spending']) expect(ui.queryByTestId(id, { includeHiddenElements: true })).toBeNull();
  });

  it('Budgets: the total left of the total budgeted, then a ring and what is left per budget (Phase 24)', async () => {
    const a = actions();
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={a} />);
    const g = ui.getByTestId('home-budget');
    expect(within(g).getByText('$720.75 left in budgets')).toBeTruthy();
    expect(g).toHaveTextContent('of $960.00', { exact: false });
    const rows = within(g).getAllByTestId('home-budget-row');
    expect(rows).toHaveLength(5);
    const gro = rows.find((r) => r.props.accessibilityLabel.startsWith('Groceries'))!;
    expect(gro.props.accessibilityLabel).toBe('Groceries: $333.55 left, $116.45 of $450.00 spent');
    expect(gro).toHaveTextContent('$333.55Groceries', { exact: true });
    // 116.45 / 450.00 = 25.88 % of the ring (2π × 27 = 169.65 → 43.90), in the category's own colour
    const arcs = (r: typeof gro) => within(r).queryAllByTestId('budget-ring-fill', { includeHiddenElements: true });
    const fill = arcs(gro)[0]!.props as { stroke: { payload: number } | string; strokeDasharray: string[] | string };
    expect(parseFloat(String(fill.strokeDasharray).split(/[ ,]/)[0]!)).toBeCloseTo(43.9, 1);
    expect(arcs(rows.find((r) => r.props.accessibilityLabel.startsWith('Entertainment'))!)).toHaveLength(0); // nothing spent, no arc
    await act(async () => { fireEvent.press(gro); });
    expect(a.open).toHaveBeenCalledWith('/budget');
  });

  it('Next up: 5 to come, 3 done; Done is folded and lists what was paid or received; Later is folded', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getAllByTestId('upcoming-row')).toHaveLength(3);
    await act(async () => { fireEvent.press(ui.getByTestId('next-up-more')); });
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
  it('Cash over time: the forecast chart; the line of paydays and bills is on Home (Phase 23) (through Nov 30, lowest $2,779.83 on Nov 18)', async () => {
    const ui = await render(<ToastProvider><Planning /></ToastProvider>);
    const card = ui.getByTestId('cash-outlook');
    expect(card).toHaveTextContent('Cash over time', { exact: false });
    expect(ui.queryByTestId('timeline')).toBeNull();
    await act(async () => { fireEvent(within(card).getByTestId('cash-chart'), 'layout', { nativeEvent: { layout: { width: 320, height: 120 } } }); });
    expect(within(card).getByLabelText('Projected cash through Nov 30. Lowest $2,779.83 on Nov 18.')).toBeTruthy();
    // it sits right after the Balance by day button, before everything else on Planning
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"testID":"plan-by-day"')).toBeLessThan(json.indexOf('"testID":"cash-outlook"'));
  });
});
