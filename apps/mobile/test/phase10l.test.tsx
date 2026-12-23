import { act, fireEvent, render, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { lookScheme } from '@clarity/design-system';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 0, routes: ROUTES }, navigateToTab: mockGoTab });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
const mockGoTab = jest.fn();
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

/** Phase 27: Daybreak, the default colour. */
const light = lookScheme('daybreak', 'light');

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
  it('the timeline (Phase 27: the sun’s path under Safe to Spend): described in words; 4 paydays and 9 bills and transfers on the sun’s path; the low ring', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    const card = within(ui.getByTestId('sts-card'));
    expect(card.getByTestId('timeline-pic').props.accessibilityLabel).toBe('From today to Dec 31: 4 paydays and 9 bills or transfers; lowest $2,621.42 on Dec 1.');
    expect(ui.getAllByTestId('timeline-in')).toHaveLength(4);
    expect(ui.getAllByTestId('timeline-out')).toHaveLength(9);
    // Dec 1 is 18 of 48 days along = 37.5 %; on a 332 pt sky inset 22: 22 + 0.375 × 288 − 9 (half the ring) = 121
    await act(async () => { ui.getByTestId('timeline').props.onLayout({ nativeEvent: { layout: { width: 332, height: 100 } } }); /* the swipe handler on this view makes fireEvent skip it */ });
    expect(ui.getByTestId('timeline-low').props.style[0].left).toBe(121);
    // paydays Nov 19, Dec 3, Dec 17, Dec 31 = days 6, 20, 34, 48 of 48: 22 + 288 × d/48 − 6.5
    expect(ui.getAllByTestId('timeline-in').map((x) => Math.round(x.props.style[0].left * 10) / 10)).toEqual([51.5, 135.5, 219.5, 303.5]);
  });

  it('Next up (first: Electricity, Wed 18), the budgets, the bank list and its details; This week is on Reports', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getAllByTestId('upcoming-row')[0]).toHaveTextContent('Wed18Electricity≈−$91.40Estimated$2,779.83', { exact: true });
    expect(ui.getByTestId('bank-today')).toHaveTextContent('Everyday Checking$2,871.23', { exact: false });
    expect(ui.getByTestId('bank-today')).toHaveTextContent('Visa Card$253.41 owed', { exact: false });
    expect(ui.getByTestId('home-budget')).toHaveTextContent('$720.75 left in budgets', { exact: false });
    expect(ui.queryByTestId('week-total')).toBeNull();
    await act(async () => { fireEvent.press(ui.getByTestId('balance-details-toggle')); });
    const json = JSON.stringify(ui.toJSON());
    const at = (id: string) => json.indexOf(`"testID":"${id}"`);
    const seq = ['safe-to-spend', 'upcoming', 'home-budget', 'bank-today', 'accounts-card', 'month-end'].map(at);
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
  it('the month and its net, then income and spending (Phase 23); each row carries its date and category (Phase 24)', async () => {
    const ui = await render(<Transactions />);
    expect(ui.getByTestId('tx-income')).toHaveTextContent('$1,860.00');
    expect(ui.getByTestId('tx-spending')).toHaveTextContent('$1,723.73');
    expect(ui.getByTestId('tx-net')).toHaveTextContent('+$136.27', { exact: true });
    expect(ui.getByTestId('tx-summary')).toHaveTextContent('November 2026+$136.27$1,860.00 income, $1,723.73 spendingnet', { exact: true });
    expect(ui.getAllByTestId('tx-row')[0]).toHaveTextContent('Whole FoodsNov 12 · Groceries−$64.12', { exact: true });
  });
});

describe('Budget', () => {
  it('a liquid tile per budget (26% for Groceries); Where it went after the lists, five largest then 2 more', async () => {
    const ui = await render(<BudgetScreen />);
    expect(ui.getByTestId('budget-left')).toHaveTextContent('$720.75');
    const gro = ui.getByTestId('budget-cat_groceries');
    expect(within(gro).getByLabelText('26% of budget spent')).toBeTruthy();
    expect(ui.getByTestId('budget-hero')).toHaveTextContent('Left to spend$720.75$239.25 spent of $960.00TodayEvery budgeted category is within its amount', { exact: false });
    const ring = ui.getByTestId('spending-ring');
    expect(within(ring).getByTestId('ring-total')).toHaveTextContent('$1,723.73'); // read out (not hidden with the drawing)
    expect(within(ring).getByTestId('ring-centre')).toHaveTextContent('$1,723.73spent in November');
    // Phase 29: mark, name, share and amount on one line; "of purchases" is read out with each and written once in the note
    const expected = [['cat_housing', 'Rent & mortgage', '84%', '$1,450.00'], ['cat_groceries', 'Groceries', '7%', '$116.45'], ['cat_dining', 'Dining out', '3%', '$50.10'], ['cat_transport', 'Transport', '3%', '$48.20'], ['cat_shopping', 'Shopping', '1%', '$24.50']] as const;
    for (const [id, name, pct, amount] of expected) {
      expect(within(ring).getByTestId(`ring-${id}`)).toHaveTextContent(`${name}${pct}${amount}`, { exact: true });
      expect(within(ring).getByTestId(`ring-${id}`).props.accessibilityLabel).toBe(`${name}, ${pct} of purchases, ${amount}`);
    }
    expect(ring).toHaveTextContent('Shares are of purchases.', { exact: false });
    // in that order (largest first), and nothing else before "2 more"
    const rj = JSON.stringify(ring.props ? ui.toJSON() : null);
    const pos = expected.map(([id]) => rj.indexOf(`"testID":"ring-${id}"`));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(within(ring).getByTestId('ring-more')).toHaveTextContent('2 more categories2%$34.48', { exact: true }); // with their sum: 18.99 + 15.49
    expect(bg(within(within(ring).getByTestId('ring-cat_housing')).getByTestId('ring-mark', { includeHiddenElements: true }))).toBe('#2559DB'); // Phase 29: the colour of its part of the ring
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
  it('the slider stays under the finger as wide as the tab it passes, and settles on a tab also when that is the open one (Phase 33)', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'clear' } };
    mockGoTab.mockClear();
    // with Reduce Motion nothing is animated, so every place can be read (an animated one lives on the phone's native side)
    const calm = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const ui = await render(<TabsLayout />);
    await act(async () => { await Promise.resolve(); });
    const tabs = [[4, 50], [54, 90], [144, 80], [224, 90], [314, 60]] as const; // Home is open; middles 29, 99, 184, 269, 344
    for (const [i, t] of ui.getAllByRole('tab').entries()) await fireEvent(t, 'layout', { nativeEvent: { layout: { x: tabs[i]![0], y: 0, width: tabs[i]![1], height: 52 } } });
    const row = () => ui.getByTestId('tab-row').props as Record<string, (e: unknown) => unknown>;
    let t = 0, was = 0;
    const touch = (pageX: number, start = false) => {
      const before = start ? pageX : was, then = t;
      t += 16; was = pageX;
      const one = { touchActive: true, startPageX: pageX, startPageY: 700, startTimeStamp: 16, currentPageX: pageX, currentPageY: 700, currentTimeStamp: t, previousPageX: before, previousPageY: 700, previousTimeStamp: then };
      return { nativeEvent: { touches: [{}], changedTouches: [{}], pageX, pageY: 700 }, touchHistory: { touchBank: [one], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t }, persist: () => undefined, currentTarget: 1, target: 1 };
    };
    /** The middle of the slider in the row (its box is 200 wide) and its width. */
    const lens = () => {
      const pill = ui.getByTestId('tab-lens', { includeHiddenElements: true });
      const move = Object.assign({}, ...(StyleSheet.flatten(pill.parent!.props.style).transform as object[])) as { translateX: number };
      return [Math.round(move.translateX + 100), Math.round(StyleSheet.flatten(pill.props.style).width as number)];
    };
    const LEFT = 11; // the row starts 11 pt from the screen's edge
    expect(lens()).toEqual([29, 50]);
    const slide = async (...xs: number[]) => {
      await act(async () => {
        row().onStartShouldSetResponderCapture!(touch(xs[0]! + LEFT, true));
        const move = touch(xs[1]! + LEFT);
        row().onMoveShouldSetResponderCapture!(move); // counts the movement, as React Native does before it asks
        expect(row().onMoveShouldSetResponder!(move)).toBe(true);
        row().onResponderGrant!(touch(xs[1]! + LEFT));
      });
      for (const x of xs.slice(2)) await act(async () => { row().onResponderMove!(touch(x + LEFT)); });
    };
    const lift = () => act(async () => { row().onResponderRelease!(touch(was)); });
    // where two tabs of different width meet it neither jumps nor turns back
    await slide(29, 45, 140);
    const a = lens();
    await act(async () => { row().onResponderMove!(touch(143 + LEFT)); });
    const b = lens();
    expect([a[0], b[0]]).toEqual([140, 143]);
    expect(Math.abs(b[1]! - a[1]!)).toBeLessThanOrEqual(1);
    await act(async () => { row().onResponderMove!(touch(184 + LEFT)); });
    expect(lens()).toEqual([184, 80]);
    await lift();
    expect(mockGoTab).toHaveBeenCalledTimes(1);
    expect(mockGoTab).toHaveBeenCalledWith(expect.stringMatching(/budget/));
    // Home is still the open tab here (the router is a stand-in): let go over it, and the slider goes back onto it
    await slide(29, 45, 48);
    expect(lens()[0]).toBe(48);
    await lift();
    expect(mockGoTab).toHaveBeenCalledTimes(1);
    expect(lens()).toEqual([29, 50]);
    // a touch the system takes away puts it back too
    await slide(29, 60, 200);
    await act(async () => { row().onResponderTerminate!(touch(200 + LEFT)); });
    expect(lens()).toEqual([29, 50]);
    calm.mockResolvedValue(false);
  });
  it('Liquid: scrolling down slides the tabs away (no longer pressable or read out); Classic stays put', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'classic' } };
    const classic = await render(<TabsLayout />);
    await act(async () => { tabBar.report(100, false); tabBar.report(400, false); });
    expect(classic.getByTestId('tab-capsule').props.pointerEvents).toBe('auto');
    expect(classic.getByTestId('tab-capsule').props.accessibilityElementsHidden).toBeFalsy();
    await classic.unmount();
    await act(async () => { tabBar.show(); });
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'liquid' } };
    const ui = await render(<TabsLayout />);
    const capsule = () => ui.getByTestId('tab-capsule', { includeHiddenElements: true });
    expect(capsule().props.pointerEvents).toBe('auto');
    await act(async () => { tabBar.report(100, false); tabBar.report(400, false); });
    expect(capsule().props.pointerEvents).toBe('none');
    expect(capsule().props.accessibilityElementsHidden).toBe(true);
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
