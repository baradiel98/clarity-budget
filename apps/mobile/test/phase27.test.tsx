import { act, fireEvent, render, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { buildDemoWorkspace, updateSettings } from '@clarity/data';
import { LOOKS, lookScheme } from '@clarity/design-system';
import type { WorkspaceData } from '@clarity/shared';

/** Phase 27 on the phone (component tests in Node; not a simulator or a device): Daybreak, the sun, the liquid tiles, the six colours. Sample data, Fri, Nov 13, 2026. */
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
  useRun: () => async (fn: (ctx: unknown) => { ok: boolean; data?: WorkspaceData }) => { mockRuns.push(fn({ data: mockData, now: Date.UTC(2026, 10, 13), today: '2026-11-13', newId: (p: string) => `${p}_1` })); return { ok: true }; },
}));
const mockRuns: unknown[] = [];

import BudgetScreen from '../app/(tabs)/budget';
import Preferences from '../app/manage/preferences';
import { HomeView } from '../src/features/Home';
import { Card } from '../src/ui/Card';
import { Screen } from '../src/ui/Screen';
import { dayAt } from '../src/ui/SunArc';
import { ThemeProvider, useTheme } from '../src/ui/theme';

const hid = { includeHiddenElements: true } as const;
const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
beforeEach(() => { mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13)); mockRuns.length = 0; });

describe('the sun on Home', () => {
  const show = () => render(<HomeView data={mockData} today="2026-11-13" backup={{ due: false, reason: null }} actions={{ explain: jest.fn(), open: jest.fn(), add: jest.fn() }} />);
  it('a swipe is counted in days from where the sun was, and stops at today and the last day', () => {
    expect(dayAt(0, 30, 6, 48)).toBe(5);
    expect(dayAt(20, -30, 6, 48)).toBe(15);
    expect(dayAt(3, -300, 6, 48)).toBe(0);
    expect(dayAt(40, 300, 6, 48)).toBe(48);
  });
  it('"Why?" is the main text colour in Clear sky, the link colour in the other five', async () => {
    for (const look of LOOKS) {
      const ui = await render(<ThemeProvider preference="light" look={look}><HomeView data={mockData} today="2026-11-13" backup={{ due: false, reason: null }} actions={{ explain: jest.fn(), open: jest.fn(), add: jest.fn() }} /></ThemeProvider>);
      const c = lookScheme(look, 'light');
      expect(flat(within(ui.getByTestId('why-sts')).getByText('Why?')).color).toBe(look === 'clearsky' ? c.text : c.accent);
      await ui.unmount();
    }
  });
  it('screen readers move it a day at a time and hear the day, its balance and what it holds', async () => {
    const ui = await show();
    const s = () => ui.getByTestId('sky-slider');
    expect(s().props.accessibilityRole).toBe('adjustable');
    expect(s().props.accessibilityValue.text).toBe('Balance now: $2,871.23.');
    const step = async (actionName: string) => { await act(async () => { fireEvent(s(), 'accessibilityAction', { nativeEvent: { actionName } }); }); };
    await step('decrement');
    expect(s().props.accessibilityValue.text).toBe('Balance now: $2,871.23.'); // never before today
    for (let i = 0; i < 5; i++) await step('increment');
    // Nov 18: electricity, an estimate: 2,871.23 − 91.40
    expect(s().props.accessibilityValue.text).toBe('Wed, Nov 18: $2,779.83. Electricity ≈ −$91.40');
    expect(ui.getByTestId('sky-day')).toHaveTextContent('Electricity ≈ −$91.40 Projected end of day, estimates included.');
  });
  it('a tap goes to the day under the finger', async () => {
    const ui = await show();
    await act(async () => { ui.getByTestId('timeline').props.onLayout({ nativeEvent: { layout: { width: 332, height: 198 } } }); /* the swipe handler on this view makes fireEvent skip it */ });
    // 288 pt for 48 days = 6 pt a day, from 22 pt in: day 6 (Nov 19, payday) is at 58
    await act(async () => { fireEvent.press(ui.getByTestId('sky-slider'), { nativeEvent: { locationX: 58 } }); });
    expect(ui.getByTestId('sky-slider').props.accessibilityValue.text).toMatch(/^Thu, Nov 19: \$4,639\.83\./);
  });
  it('a quick flick that never became a swipe moves the sun on from where it was, not to the finger', async () => {
    const ui = await show();
    await act(async () => { ui.getByTestId('timeline').props.onLayout({ nativeEvent: { layout: { width: 332, height: 198 } } }); });
    const s = () => ui.getByTestId('sky-slider');
    const press = async (from: number, to: number) => {
      await act(async () => { fireEvent(s(), 'pressIn', { nativeEvent: { locationX: from } }); });
      await act(async () => { fireEvent.press(s(), { nativeEvent: { locationX: to } }); });
    };
    await press(202, 202); // a tap: (202 − 22) / 6 = day 30
    const at30 = s().props.accessibilityValue.text;
    await press(40, 58); // a flick of 18 pt to the right: 3 days on
    expect(s().props.accessibilityValue.text).toMatch(/^Wed, Dec 16/);
    await press(100, 82); // and 3 back
    expect(s().props.accessibilityValue.text).toBe(at30);
  });
  it('a fast swipe counts from where the finger came down, also what it moved before the swipe was recognised', async () => {
    const ui = await show();
    const sky = () => ui.getByTestId('timeline').props as Record<string, (e: unknown) => unknown>;
    await act(async () => { sky().onLayout!({ nativeEvent: { layout: { width: 332, height: 198 } } }); });
    let t = 0, was = 0;
    const touch = (x: number, start = false) => {
      const before = { x: start ? x : was, t };
      t += 16; was = x;
      const one = { touchActive: true, startPageX: x, startPageY: 60, startTimeStamp: 16, currentPageX: x, currentPageY: 60, currentTimeStamp: t, previousPageX: before.x, previousPageY: 60, previousTimeStamp: before.t };
      return { nativeEvent: { touches: [{}], changedTouches: [{}], pageX: x, pageY: 60 }, touchHistory: { touchBank: [one], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t }, persist: () => undefined, currentTarget: 1, target: 1 };
    };
    const day = () => ui.getByTestId('sky-slider').props.accessibilityValue.text as string;
    // down at 40, already at 130 when it is recognised, lifted at 160: 120 pt / 6 = 20 days, Dec 3
    await act(async () => {
      sky().onStartShouldSetResponderCapture!(touch(40, true));
      expect(sky().onMoveShouldSetResponderCapture!(touch(130))).toBe(true);
      sky().onResponderGrant!(touch(130));
    });
    expect(day()).toMatch(/^Sat, Nov 28/); // 15 days at once
    await act(async () => { sky().onResponderMove!(touch(160)); sky().onResponderRelease!(touch(160)); });
    expect(day()).toMatch(/^Thu, Dec 3/);
  });
  it('the sun keeps to its path: every height between two days is on the curve', async () => {
    const ui = await show();
    await act(async () => { ui.getByTestId('timeline').props.onLayout({ nativeEvent: { layout: { width: 332, height: 198 } } }); });
    await act(async () => { fireEvent.press(ui.getByTestId('sky-slider'), { nativeEvent: { locationX: 166 } }); }); // the middle: the top of the arc
    const move = Object.assign({}, ...(flat(ui.getByTestId('sun', hid)).transform as object[]));
    expect(move.translateX).toBeCloseTo(166, 0);
    expect(move.translateY).toBeCloseTo(32, 0);
  });
});

describe('Budget: liquid tiles', () => {
  it('five tiles: one, then two and two; the liquid is as high as the share spent; a tap opens the amount to change', async () => {
    const ui = await render(<BudgetScreen />);
    const five = ui.getByTestId('budget-budgeted');
    const fills = within(five).getAllByTestId('liquid-fill', hid).map((x) => flat(x).height);
    expect(fills).toHaveLength(5);
    expect(fills[0]).toBe('26%'); // Groceries, $116.45 of $450.00
    const tile = ui.getByTestId('budget-cat_groceries');
    expect(tile).toHaveTextContent('Groceries$333.55left$116.45 spent of $450.00');
    await act(async () => { fireEvent.press(tile); });
    expect(ui.getByTestId('budget-input').props.value).toBe('450.00');
  });
});

describe('the six colours', () => {
  function Probe() { const t = useTheme(); return <Text testID="probe">{JSON.stringify([t.c.bg, t.c.accent, t.cta])}</Text>; }
  it('each applies in light and dark; Daybreak when none is chosen', async () => {
    const read = async (look?: (typeof LOOKS)[number], pref: 'light' | 'dark' = 'light') => { const ui = await render(<ThemeProvider preference={pref} look={look}><Probe /></ThemeProvider>); const v = JSON.parse(String(ui.getByTestId('probe').props.children)); await ui.unmount(); return v; };
    expect(await read()).toEqual(['#CFE3FF', '#3F2A86', '#1C1930']);
    const seen = new Set<string>();
    for (const l of LOOKS) for (const p of ['light', 'dark'] as const) {
      const v = await read(l, p);
      expect(v.slice(0, 2)).toEqual([lookScheme(l, p === 'dark' ? 'dim' : 'light').bg, lookScheme(l, p === 'dark' ? 'dim' : 'light').accent]);
      seen.add(v.join());
    }
    expect(seen.size).toBe(12);
  });
  it('Preferences: Daybreak is chosen; a press saves another', async () => {
    const ui = await render(<Preferences />);
    const chosen = () => LOOKS.filter((l) => ui.getByTestId(`look-${l}`).props.accessibilityState.selected);
    expect(chosen()).toEqual(['daybreak']);
    await act(async () => { fireEvent.press(ui.getByTestId('look-lagoon')); });
    expect(mockRuns).toEqual([updateSettings({ data: mockData, now: Date.UTC(2026, 10, 13), today: '2026-11-13', newId: (p: string) => `${p}_1` } as never, { look: 'lagoon' })]);
  });
  it('Reduce Transparency (iOS): solid panels and no sky', async () => {
    const spy = jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(true);
    const ui = await render(<ThemeProvider preference="light"><Screen title="x"><Card testID="g"><Text>y</Text></Card></Screen></ThemeProvider>);
    await act(async () => { await Promise.resolve(); });
    expect(flat(ui.getByTestId('g')).backgroundColor).toBe('#F9FCFF');
    expect(ui.queryByTestId('sky', hid)).toBeNull();
    spy.mockRestore();
  });
});
