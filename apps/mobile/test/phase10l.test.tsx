import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { light } from '@clarity/design-system';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 0, routes: ROUTES }, navigateToTab: jest.fn() });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => jest.fn(async () => ({ ok: true })),
}));

import TabsLayout from '../app/(tabs)/_layout';
import Transactions from '../app/(tabs)/transactions';
import BudgetScreen from '../app/(tabs)/budget';
import Planning from '../app/(tabs)/planning';
import ReportsScreen from '../app/(tabs)/reports';
import { ToastProvider } from '../src/ui/Toast';
import { HomeView } from '../src/features/Home';
import { nearestTab, nextHidden, tabBar } from '../src/state/tabBar';
import { demoBanner } from '../src/state/demo';
import { DemoBanner } from '../src/ui/Screen';
import { Money } from '../src/ui/Money';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 10L: the mobile app in the web's 10I–10K design (component tests in Node; not a simulator or a device).
 * Hand-checked values (sample data, Fri, Nov 13, 2026; the same as apps/web/e2e/phase10i/10j.spec.ts):
 *   Runway: Nov 13 → Dec 31; paydays Nov 19, Dec 3, Dec 17, Dec 31 = 4; cash bills and transfers = 9; lowest $2,621.42
 *   on Dec 1. Last 7 days: 52.33 + 38.60 + 15.49 + 48.20 + 5.75 + 64.12 = $224.49.
 *   November: income $1,860.00, spending $1,723.73, net +$136.27. Budget: $720.75 left of $960.00; Groceries 116.45 of
 *   450.00 = 26% → ring arc 0.26 × 2π × 21 = 34.31. Where it went: $1,723.73; Rent 84%, Groceries 7%, Dining out 3%,
 *   Transport 3%, Shopping 1% (+ 2 more). Colours (light): Groceries #2F6BF0, Dining out #D9307A, Rent #C026D3.
 */
const bg = (el: { props: { style?: unknown } }) => [el.props.style].flat(3).reduce<string | undefined>((v, s) => (s && typeof s === 'object' && 'backgroundColor' in s ? (s as { backgroundColor: string }).backgroundColor : v), undefined);
const actions = () => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });

beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); tabBar.show(); });

describe('Home', () => {
  it('the runway (Phase 11B: moved to Planning, Cash over time): described in words; 4 paydays above the line, 9 bills and transfers below; the low ring', async () => {
    const home = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(home.queryByTestId('runway-pic', { includeHiddenElements: true })).toBeNull();
    await home.unmount();
    const ui = await render(<ToastProvider><Planning /></ToastProvider>);
    expect(within(ui.getByTestId('cash-outlook')).getByTestId('runway-pic')).toBeTruthy();
    expect(ui.getByTestId('runway-pic').props.accessibilityLabel).toBe('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
    expect(ui.getAllByTestId('runway-in')).toHaveLength(4);
    expect(ui.getAllByTestId('runway-out')).toHaveLength(9);
    // Dec 1 is 18 of 48 days along = 37.5%
    expect([ui.getByTestId('runway-low').props.style].flat().find((s: any) => s && 'left' in s).left).toBe('37.5%');
  });

  it('Phase 11B: the bills checklist (first: Electricity, Wed, Nov 18), Accounts, the month’s budget and coloured Recent circles; This week is on Reports', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getAllByTestId('upcoming-row')[0]).toHaveTextContent('ElectricityIn 5 days · Wed, Nov 18', { exact: false });
    const accts = ui.getAllByTestId('account-row');
    expect(accts).toHaveLength(2);
    expect(accts[0]).toHaveTextContent('Everyday Checking$2,871.23');
    expect(accts[1]).toHaveTextContent('Visa Card$253.41 owed');
    expect(ui.getByTestId('home-budget-left')).toHaveTextContent('$720.75');
    expect(ui.queryByTestId('week-total')).toBeNull();
    const recent = ui.getAllByTestId('recent-row');
    expect(bg(within(recent[0]!).getByTestId('cat-circle', { includeHiddenElements: true }))).toBe('#2F6BF0'); // Whole Foods, Groceries
    expect(bg(within(recent[1]!).getByTestId('cat-circle', { includeHiddenElements: true }))).toBe('#D9307A'); // Blue Bottle Coffee, Dining out
    // order (Budget First): Safe to Spend, Budgets, Bills and income, Accounts (with the month-end figure), Recent
    const json = JSON.stringify(ui.toJSON());
    const at = (id: string) => json.indexOf(`"testID":"${id}"`);
    const seq = ['safe-to-spend', 'home-budget', 'upcoming', 'accounts-card', 'month-end', 'recent'].map(at);
    expect(seq.every((v) => v > -1)).toBe(true);
    expect([...seq].sort((a, b) => a - b)).toEqual(seq);
    await ui.unmount();
    // This week, unchanged, first on Reports
    const rep = await render(<ReportsScreen />);
    const week = rep.getByTestId('report-week');
    expect(within(week).getByTestId('week-total')).toHaveTextContent('$224.49');
    expect(within(week).getAllByTestId('week-col')).toHaveLength(7);
    expect(within(week).getByTestId('week-note')).toHaveTextContent('Most on Thu, Nov 12: $64.12, mostly Groceries. Recorded spending only.');
    const rj = JSON.stringify(rep.toJSON());
    expect(rj.indexOf('"testID":"report-week"')).toBeLessThan(rj.indexOf('"testID":"report-bars"'));
  });
});

describe('Transactions', () => {
  it('income and spending side by side, a split bar in proportion, the net; category circles', async () => {
    const ui = await render(<Transactions />);
    expect(ui.getByTestId('tx-income')).toHaveTextContent('$1,860.00');
    expect(ui.getByTestId('tx-spending')).toHaveTextContent('$1,723.73');
    expect(ui.getByTestId('tx-net')).toHaveTextContent('Net +$136.27');
    expect([ui.getByTestId('tx-split-income', { includeHiddenElements: true }), ui.getByTestId('tx-split-spending', { includeHiddenElements: true })].map((v) => [v.props.style].flat().find((s: any) => s && 'flex' in s).flex)).toEqual([186000, 172373]);
    expect(ui.getByTestId('tx-split', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true); // the figures say it in words
  });
});

describe('Budget', () => {
  it('a ring per budget (26% for Groceries, today’s dot); Where it went after the lists, five largest then 2 more', async () => {
    const ui = await render(<BudgetScreen />);
    expect(ui.getByTestId('budget-left')).toHaveTextContent('$720.75');
    const gro = ui.getByTestId('budget-cat_groceries');
    expect(within(gro).getByLabelText('26% of budget spent')).toBeTruthy();
    const fill = within(gro).getByTestId('budget-ring-fill', { includeHiddenElements: true });
    expect(Number([fill.props.strokeDasharray].flat()[0])).toBeCloseTo(34.31, 1); // react-native-svg parses the dash pattern into a list
    expect(within(gro).getByTestId('budget-ring-today', { includeHiddenElements: true })).toBeTruthy();
    const ring = ui.getByTestId('spending-ring');
    expect(within(ring).getByTestId('ring-total')).toHaveTextContent('$1,723.73'); // read out (not hidden with the drawing)
    expect(within(ring).getByTestId('ring-centre')).toHaveTextContent('$1,723.73spent in November');
    const expected = [['cat_housing', 'Rent & mortgage84% of purchases$1,450.00'], ['cat_groceries', 'Groceries7% of purchases$116.45'], ['cat_dining', 'Dining out3% of purchases$50.10'], ['cat_transport', 'Transport3% of purchases$48.20'], ['cat_shopping', 'Shopping1% of purchases$24.50']] as const;
    for (const [id, t] of expected) expect(within(ring).getByTestId(`ring-${id}`)).toHaveTextContent(t);
    // in that order (largest first), and nothing else before "2 more"
    const rj = JSON.stringify(ring.props ? ui.toJSON() : null);
    const pos = expected.map(([id]) => rj.indexOf(`"testID":"ring-${id}"`));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(within(ring).getByTestId('ring-more')).toHaveTextContent('2 more categories');
    expect(bg(within(within(ring).getByTestId('ring-cat_housing')).getByTestId('cat-circle', { includeHiddenElements: true }))).toBe('#C026D3');
    await act(async () => { fireEvent.press(within(ring).getByTestId('ring-more')); });
    expect(within(ring).getByTestId('ring-cat_health')).toBeTruthy();
    expect(within(ring).getByTestId('ring-cat_subscriptions')).toBeTruthy();
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"testID":"budget-budgeted"')).toBeLessThan(json.indexOf('"testID":"spending-ring"'));
    expect(json.indexOf('"testID":"budget-unbudgeted"')).toBeLessThan(json.indexOf('"testID":"spending-ring"'));
  });
});

describe('tab bar', () => {
  it('hide rule (as the web): down more than 6 hides, up more than 6 / near the top / the end shows, small moves keep it', () => {
    expect(nextHidden(false, 300, 200, false)).toBe(true); // down 100
    expect(nextHidden(true, 290, 300, false)).toBe(false); // up 10
    expect(nextHidden(true, 296, 300, false)).toBe(true); // up 4: no change
    expect(nextHidden(false, 304, 300, false)).toBe(false); // down 4: no change
    expect(nextHidden(true, 30, 20, false)).toBe(false); // near the top
    expect(nextHidden(true, 900, 800, true)).toBe(false); // the end of the page
  });
  it('drag: letting go picks the tab whose centre is nearest', () => {
    const tabs = [{ x: 5, w: 60 }, { x: 65, w: 90 }, { x: 155, w: 62 }, { x: 217, w: 70 }];
    // centres 35, 110, 186, 252: x = 150 is 40 from Transactions and 36 from Budget
    expect([0, 34, 100, 150, 190, 300].map((x) => nearestTab(x, tabs))).toEqual([0, 0, 1, 2, 2, 3]);
  });
  it('scrolling down slides the tabs away (no longer pressable or read out); Add stays', async () => {
    const ui = await render(<TabsLayout />);
    const capsule = () => ui.getByTestId('tab-capsule', { includeHiddenElements: true });
    expect(capsule().props.pointerEvents).toBe('auto');
    await act(async () => { tabBar.report(100, false); tabBar.report(400, false); });
    expect(capsule().props.pointerEvents).toBe('none');
    expect(capsule().props.accessibilityElementsHidden).toBe(true);
    expect(ui.getByLabelText('Add Transaction')).toBeTruthy();
    await act(async () => { tabBar.report(380, false); });
    expect(capsule().props.pointerEvents).toBe('auto');
  });
});

describe('fixes: sample-data banner and headline cents', () => {
  it('the sample-data note is a banner at the top of the page (not a pill over the content); Exit demo leaves', async () => {
    const exit = jest.fn();
    const off = await render(<DemoBanner />);
    expect(off.queryByTestId('demo-banner')).toBeNull();
    await off.unmount();
    await act(async () => { demoBanner.set(true, exit); });
    const ui = await render(<DemoBanner />);
    expect(ui.getByTestId('demo-banner')).toHaveTextContent('Sample data. Nothing is saved.Exit demo'); // Phase 18: the web's Phase 17 wording
    await act(async () => { fireEvent.press(ui.getByTestId('demo-exit')); });
    expect(exit).toHaveBeenCalledTimes(1);
    await ui.unmount();
    await act(async () => { demoBanner.set(false, null); });
    // the tab bar no longer carries a floating pill
    const bar = await render(<TabsLayout />);
    expect(bar.queryByTestId('demo-pill')).toBeNull();
  });

  it('headline figures show the cents smaller, in the same colour as the dollars (Phase 11A, owner); the spoken amount is whole', async () => {
    const ui = await render(<Money cents={242142} currency="USD" variant="hero" splitCents testID="m" />);
    const m = ui.getByTestId('m');
    expect(m).toHaveTextContent('$2,421.42');
    expect(m.props.accessibilityLabel).toBe('$2,421.42');
    const cents = ui.getByText('.42');
    const size = (el: { props: { style?: unknown } }) => [el.props.style].flat(3).reduce<number | undefined>((v, st) => (st && typeof st === 'object' && 'fontSize' in st ? (st as { fontSize: number }).fontSize : v), undefined);
    const colour = (el: { props: { style?: unknown } }) => [el.props.style].flat(3).reduce<string | undefined>((v, st) => (st && typeof st === 'object' && 'color' in st ? (st as { color: string }).color : v), undefined);
    expect(size(cents)).toBeLessThan(size(m)!);
    expect(colour(cents)).toBe(colour(m));
    expect(colour(cents)).toBe(light.text);
    // a red figure ("Short by") keeps red cents
    const neg = await render(<Money cents={57858} currency="USD" variant="hero" color="negative" splitCents testID="n" />);
    expect(colour(neg.getByText('.58'))).toBe(light.negative);
    expect(colour(neg.getByTestId('n'))).toBe(light.negative);
    const plain = await render(<Money cents={242142} currency="USD" testID="p" />);
    expect(plain.queryByText('.42')).toBeNull(); // only headline figures split
  });
});
