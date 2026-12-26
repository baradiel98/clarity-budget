import { AccessibilityInfo, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockIndex = 0;
const mockGo = jest.fn();
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: mockIndex, routes: ROUTES }, navigateToTab: mockGo });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false, store: { get data() { return mockData; } } } }),
}));

import TabsLayout from '../app/(tabs)/_layout';
import { lookScheme } from '@clarity/design-system';
import { ThemeProvider } from '../src/ui/theme';
import { lensOver, nameRange, roomAt, SHOWN, sinkAfter, springOf, tripOf, zoomOf, zoomRange } from '../src/state/tabGlass';

/**
 * Phase 59: the website's glass lens in the phone app's bar (component tests in Node: Apple's glass itself, and how it looks on
 * a phone, are not seen here).
 */
describe('sizes', () => {
  it('a short name grows by 23 %, one from 72 pt by 10 %, and in between evenly', () => {
    expect(zoomOf(20)).toBeCloseTo(0.23);
    expect(zoomOf(27)).toBeCloseTo(0.23);
    expect(zoomOf(31.5)).toBeCloseTo(0.165); // half way from 27 to 36
    expect(zoomOf(36)).toBeCloseTo(0.1);
    expect(zoomOf(60)).toBeCloseTo(0.1);
  });
  it('the lens is wide enough for the enlarged name, stays in the middle of its tab, and gives way at the screen’s edge without cutting the name', () => {
    // half 40: 40 × 1.1 + 18 = 62 a side, more than the tab's 45 + 11
    expect(lensOver({ x: 100, w: 90 }, 40)).toEqual({ x: 83, w: 124 });
    // a small tab: never less than 46 a side
    expect(lensOver({ x: 0, w: 40 }, 16)).toEqual({ x: -26, w: 92 });
    // only 34 to the edge: 34 a side; only 12: the name's own 16 × 1.23 + 10 = 29.68
    expect(lensOver({ x: 0, w: 40 }, 16, 34)).toEqual({ x: -14, w: 68 });
    expect(lensOver({ x: 0, w: 40 }, 16, 12).w).toBeCloseTo(59.36);
  });
  it('the room at the screen’s edge counts the bar’s swelling', () => {
    // 390 wide, 45 from the left, grown by 3 % around the middle: 195 − 150 × 1.03 = 40.5; 40.5 / 1.03 − 1
    expect(roomAt(45, 390, 1.03)).toBeCloseTo(38.32, 2);
    expect(roomAt(345, 390, 1.03)).toBeCloseTo(38.32, 2);
  });
  it('springs: 0.5 s without swinging past is stiffness 157.9, damping 25.1', () => {
    const s = springOf({ beat: 0.5, ease: 1 });
    expect(s.stiffness).toBeCloseTo(157.91, 1);
    expect(s.damping).toBeCloseTo(25.13, 1);
  });
  it('a tap keeps the lens up 380 ms from touch-down, and longer when the trip needs it', () => {
    expect(SHOWN).toBe(380);
    expect(sinkAfter(80, 0)).toBe(300);
    expect(sinkAfter(200, 1)).toBe(370); // 180 left, but the far end takes 370
    expect(tripOf(30, 330, 400)).toBe(1);
    expect(tripOf(30, 180, 400)).toBeCloseTo(0.5);
  });
  it('only the name under the lens shows in it; half way between two, both do', () => {
    const tabs = [{ x: 0, w: 60 }, { x: 60, w: 80 }, { x: 140, w: 80 }]; // middles 30, 100, 180
    const r = nameRange(tabs, 1)!;
    expect(r.outputRange).toEqual([0, 1, 1, 0]);
    [38.4, 56.6, 149.6, 170.4].forEach((v, i) => expect(r.inputRange[i]).toBeCloseTo(v)); // gone before 30 and 180, whole at 65 and 140
    expect(zoomRange(tabs, [20, 36, 36])).toEqual({ inputRange: [30, 100, 180], outputRange: [0.23, 0.1, 0.1] });
    expect(zoomRange([{ x: 0, w: 0 }, { x: 0, w: 0 }], [1, 1])).toBeNull(); // not laid out yet: the phone would refuse it
  });
});

const hide = { includeHiddenElements: true };
const flat = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) ?? {}) as Record<string, unknown>;
type Ui = Awaited<ReturnType<typeof render>>;
const open = async (barStyle?: 'clear' | 'liquid' | 'classic', index = 0, scheme: 'light' | 'dark' = 'light'): Promise<Ui> => {
  mockIndex = index;
  mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12));
  mockData = { ...mockData, settings: { ...mockData.settings, barStyle } };
  const ui = await render(<ThemeProvider preference={scheme}><TabsLayout /></ThemeProvider>);
  await act(async () => { await Promise.resolve(); });
  for (const [i, t] of ui.getAllByRole('tab').entries()) await fireEvent(t, 'layout', { nativeEvent: { layout: { x: 4 + i * 72, y: 0, width: 72, height: 50 } } });
  return ui;
};
/** What is seen: are the glass's copies up, and are the tabs' own names away? */
const seen = (ui: Ui) => ({
  copies: ui.queryByTestId('tab-beside', hide) ? flat(ui.getByTestId('tab-beside', hide)).opacity : null,
  names: ui.getAllByTestId(/^tab-(current-)?label$/, hide).map((l) => flat(l.parent!).opacity),
  glass: ui.queryByTestId('tab-glass-native', hide)?.props.glassEffectStyle.style ?? null,
});
const REST = { copies: 0, names: [1, 1, 1, 1, 1], glass: 'none' }, UP = { copies: 1, names: [0, 0, 0, 0, 0], glass: 'clear' };

describe('the lens', () => {
  /** What the phone answers; set for every test, so that one test's phone is not the next one's. */
  const phone = ({ calm = false, reader = false } = {}) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(calm);
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(reader);
  };
  beforeEach(() => { jest.useFakeTimers(); mockGo.mockClear(); phone(); });
  afterEach(() => { jest.useRealTimers(); phone(); });
  const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

  it('at rest the bar is the plain row and its pill; a finger raises the glass; let go without choosing, it sinks again', async () => {
    const ui = await open();
    expect(seen(ui)).toEqual(REST);
    const tab = ui.getAllByRole('tab')[2]!;
    await fireEvent(tab, 'pressIn');
    expect(seen(ui)).toEqual(UP);
    await wait(2000); // as long as the finger is down
    expect(seen(ui)).toEqual(UP);
    await fireEvent(tab, 'pressOut');
    await wait(3000);
    expect(seen(ui)).toEqual(REST);
    expect(mockGo).not.toHaveBeenCalled();
    await ui.unmount();
  });

  it('a tap opens the tab once, at once; the lens is still up 300 ms after touch-down and gone soon after', async () => {
    const ui = await open();
    const tab = ui.getAllByRole('tab')[3]!;
    await fireEvent(tab, 'pressIn');
    await wait(60);
    await fireEvent.press(tab);
    await fireEvent(tab, 'pressOut');
    expect(mockGo.mock.calls).toEqual([['planning-k']]);
    await wait(240);
    expect(seen(ui)).toEqual(UP);
    await wait(3000);
    expect(seen(ui)).toEqual(REST);
    await ui.unmount();
  });

  it('while the glass is up every tab still takes a touch (iOS gives none to a see-through view)', async () => {
    const ui = await open();
    const tabs = ui.getAllByRole('tab');
    await fireEvent.press(tabs[1]!);
    expect(seen(ui)).toEqual(UP);
    for (const t of tabs) expect(flat(t).opacity ?? 1).toBe(1);
    await fireEvent.press(tabs[4]!);
    expect(mockGo.mock.calls).toEqual([['transactions-k'], ['reports-k']]);
    await wait(3000);
    expect(seen(ui)).toEqual(REST);
    await ui.unmount();
  });

  it('names in the lens: the look’s accent by day, white by night (owner); a screen reader hears each tab once', async () => {
    for (const [scheme, ink] of [['light', lookScheme('daybreak', 'light').accent], ['dark', '#FFFFFF']] as const) {
      const ui = await open('clear', 0, scheme);
      const inside = within(ui.getByTestId('tab-glass', hide));
      expect(flat(inside.getByText('Budget', hide)).color).toBe(ink);
      expect(ui.queryAllByText('Budget')).toHaveLength(0); // the names, and their copies, are not read out: the tab is
      expect(ui.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Home', 'Transactions', 'Budget', 'Planning', 'Reports']);
      await ui.unmount();
    }
  });

  /** The colours the bar's icons are drawn in: lines and soft parts, of the tabs and of the copies under the glass. */
  const inks = (ui: Ui) => {
    const found = new Set<string>(); let paths = 0;
    const walk = (n: any, inIcon: boolean): void => {
      if (!n || typeof n === 'string') return;
      if (Array.isArray(n)) return n.forEach((k) => walk(k, inIcon));
      const icon = inIcon || String(n.props?.testID ?? '').startsWith('nav-icon-');
      if (icon && n.type === 'RNSVGPath') { paths++; for (const v of [n.props.stroke, n.props.fill]) if (v?.payload !== undefined) found.add((v.payload >>> 0).toString(16)); }
      walk(n.children, icon);
    };
    walk(ui.toJSON(), false);
    expect(paths).toBeGreaterThan(9); // five icons of at least two parts
    return [...found];
  };
  it('by night every logo is white: the chosen one, the others, under the glass, on the way and after (owner: "keep the bottom bar logos white")', async () => {
    for (const style of ['clear', 'liquid'] as const) for (const index of [0, 3]) {
      const ui = await open(style, index, 'dark');
      expect(inks(ui)).toEqual(['ffffffff']);
      await fireEvent(ui.getAllByRole('tab')[1]!, 'pressIn');
      expect(inks(ui)).toEqual(['ffffffff']);
      await fireEvent.press(ui.getAllByRole('tab')[1]!);
      await fireEvent(ui.getAllByRole('tab')[1]!, 'pressOut');
      await wait(3000);
      expect(inks(ui)).toEqual(['ffffffff']);
      await ui.unmount();
    }
    const day = await open('clear', 0, 'light'); // by day white could not be read on the light bar: the accent marks the chosen tab
    expect(inks(day)).toContain(`ff${lookScheme('daybreak', 'light').accent.slice(1).toLowerCase()}`);
    expect(inks(day)).not.toContain('ffffffff');
    await day.unmount();
  });

  it('no glass lens with Reduce Motion, with a screen reader, in Liquid or Classic, or on More: tabs open all the same', async () => {
    const plain = async (ui: Ui) => {
      const tab = ui.getAllByRole('tab')[1]!;
      await fireEvent(tab, 'pressIn');
      await fireEvent.press(tab);
      expect(seen(ui).names).toEqual([1, 1, 1, 1, 1]);
      expect(seen(ui).copies ?? 0).toBe(0);
      expect(mockGo).toHaveBeenLastCalledWith('transactions-k');
      await fireEvent(tab, 'pressOut');
      await ui.unmount();
    };
    await plain(await open('liquid'));
    await plain(await open('classic'));
    await plain(await open('clear', 5)); // More has no pill to lift
    phone({ calm: true });
    await plain(await open());
    phone({ reader: true });
    await plain(await open());
    expect(mockGo).toHaveBeenCalledTimes(5);
  });

  it('tap, slide, tap again: no view mixes the phone’s own animations with JavaScript’s (React Native stops with an error there)', async () => {
    const ui = await open();
    const tabs = () => ui.getAllByRole('tab');
    const row = () => ui.getByTestId('tab-row').props as Record<string, (e: unknown) => unknown>;
    let t = 0, was = 0;
    const touch = (pageX: number) => {
      const before = was || pageX, then = t;
      t += 16; was = pageX;
      const one = { touchActive: true, startPageX: pageX, startPageY: 700, startTimeStamp: 16, currentPageX: pageX, currentPageY: 700, currentTimeStamp: t, previousPageX: before, previousPageY: 700, previousTimeStamp: then };
      return { nativeEvent: { touches: [{}], changedTouches: [{}], pageX, pageY: 700 }, touchHistory: { touchBank: [one], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t }, persist: () => undefined, currentTarget: 1, target: 1 };
    };
    await fireEvent(tabs()[1]!, 'pressIn');
    await fireEvent.press(tabs()[1]!);
    await fireEvent(tabs()[1]!, 'pressOut');
    await wait(150); // still on its way
    await act(async () => { row().onResponderGrant!(touch(60)); });
    for (const x of [90, 130, 180, 230, 270]) { await act(async () => { row().onResponderMove!(touch(x)); }); await wait(16); }
    expect(seen(ui)).toEqual(UP);
    await wait(400); // the finger rests: the lens stays
    expect(seen(ui)).toEqual(UP);
    await act(async () => { row().onResponderRelease!(touch(270)); }); // 270 − 11 = 259: nearest is Planning, 220 to 292
    expect(mockGo.mock.calls).toEqual([['transactions-k'], ['planning-k']]);
    await wait(100);
    await fireEvent.press(tabs()[4]!);
    await wait(3000);
    expect(seen(ui)).toEqual(REST);
    await ui.unmount();
  });
});
