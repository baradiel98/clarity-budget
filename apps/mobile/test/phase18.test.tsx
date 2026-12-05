import { act, fireEvent, render, within } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { dark, light } from '@clarity/design-system';
import { TERMS, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockTabIndex = 2;
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: mockTabIndex, routes: ROUTES }, navigateToTab: jest.fn() });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
}));

import { router } from 'expo-router';
import TabsLayout from '../app/(tabs)/_layout';
import { HomeView } from '../src/features/Home';
import { Card } from '../src/ui/Card';
import { Group } from '../src/ui/Group';
import { ThemeProvider } from '../src/ui/theme';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 18: the native app in the web's Phase 17 "Statement" look (component tests in Node; not a simulator or a
 * device). Tab bar (owner chose option B on the web): icons only, the current tab shows its icon and name inside the
 * lens, Add is a round button above the bar. Safe to Spend: the shared hero gradient (light #2457D6 → #1A44B5, dark
 * #1F48B8 → #142F7E); red on a shortfall with no gradient. Panels: 14 pt corners, a soft shadow in Light, a hairline in
 * dark. Section titles: 15 pt semibold in the text colour, sentence case.
 */
const flat = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) ?? {}) as Record<string, unknown>;
const actions = () => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); (router.push as jest.Mock).mockClear(); });

describe('tab bar (option B)', () => {
  it.each([[0, 'Home'], [1, 'Transactions'], [2, 'Budget'], [4, 'Reports']] as const)('on tab %i only "%s" is written out, 13 pt, in a row with its icon; the other tabs are icons with names for VoiceOver', async (index, name) => {
    mockTabIndex = index;
    const ui = await render(<TabsLayout />);
    const tabs = ui.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual([TERMS.tabs.home, TERMS.tabs.transactions, 'Budget', TERMS.tabs.planning, 'Reports']);
    const shown = ui.getAllByTestId('tab-current-label', { includeHiddenElements: true });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toHaveTextContent(name, { exact: true });
    expect(flat(shown[0]!).fontSize).toBe(13);
    expect(within(tabs[index]!).getByTestId('tab-current-label', { includeHiddenElements: true })).toBeTruthy();
    // the current tab lays its icon and name side by side with 16 pt either side; the others share the rest
    expect(flat(tabs[index]!)).toMatchObject({ flexDirection: 'row', paddingHorizontal: 16, gap: 6, flexGrow: 0 });
    for (const [i, t] of tabs.entries()) if (i !== index) {
      expect(flat(t)).toMatchObject({ flexGrow: 1, minWidth: 44 });
      expect(within(t).queryByTestId('tab-current-label', { includeHiddenElements: true })).toBeNull();
    }
    await ui.unmount();
  });

  it('a pill: the capsule and the lens are fully rounded; Add sits above the bar and opens Add Transaction', async () => {
    mockTabIndex = 2;
    const ui = await render(<TabsLayout />);
    // the lens appears once the tabs report their size, at the current tab's width
    expect(ui.queryByTestId('tab-lens', { includeHiddenElements: true })).toBeNull();
    const tabs = ui.getAllByRole('tab');
    const widths = [52, 52, 118, 52, 52];
    let x = 6;
    await act(async () => { tabs.forEach((t, i) => { fireEvent(t, 'layout', { nativeEvent: { layout: { x, y: 6, width: widths[i], height: 52 } } }); x += widths[i]!; }); });
    const lens = ui.getByTestId('tab-lens', { includeHiddenElements: true });
    expect(flat(lens)).toMatchObject({ borderRadius: 999, width: 118 });
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"accessibilityLabel":"Add Transaction"')).toBeLessThan(json.indexOf('"testID":"tab-capsule"')); // above the bar in the layout
    const add = ui.getByLabelText(TERMS.addTransaction);
    expect(flat(add)).toMatchObject({ width: 56, height: 56, borderRadius: 28 });
    await act(async () => { fireEvent.press(add); });
    expect(router.push).toHaveBeenCalledWith('/add');
    await ui.unmount();
  });
});

describe('Safe to Spend (the web\'s Phase 17 hero)', () => {
  // react-native-svg renders a gradient as [offset, colour, offset, colour, …] with colours as signed 0xAARRGGBB numbers
  const stops = (ui: Awaited<ReturnType<typeof render>>) => {
    const m = JSON.stringify(ui.toJSON()).match(/"name":"stsHero","gradient":\[([^\]]+)\]/);
    const n = m![1]!.split(',').map(Number);
    return n.flatMap((v, i) => (i % 2 ? [`#${((v >>> 0) & 0xffffff).toString(16).padStart(6, '0').toUpperCase()}@${n[i - 1]}`] : []));
  };
  it('light: the shared hero gradient #2457D6 → #1A44B5 behind white text; "Can I afford this?" in the deep blue', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getByTestId('sts-gradient')).toBeTruthy();
    expect([light.hero, light.heroEnd]).toEqual(['#2457D6', '#1A44B5']);
    expect(stops(ui)).toEqual(['#2457D6@0', '#1A44B5@1']);
    const afford = ui.getByTestId('home-afford');
    expect(flat(afford)).toMatchObject({ backgroundColor: '#FFFFFF', borderRadius: 14 });
    expect(within(afford).getByText(TERMS.canIAfford)).toHaveStyle({ color: '#1A44B5' });
  });
  it('dark: #1F48B8 → #142F7E', async () => {
    const ui = await render(<ThemeProvider preference="dark"><HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} /></ThemeProvider>);
    expect([dark.hero, dark.heroEnd]).toEqual(['#1F48B8', '#142F7E']);
    expect(stops(ui)).toEqual(['#1F48B8@0', '#142F7E@1']);
  });
  it('a shortfall keeps the plain red card: no gradient', async () => {
    const ui = await render(<HomeView data={mockData} today="2027-01-10" backup={{ due: false, reason: null }} actions={actions()} />);
    expect(flat(ui.getByTestId('sts-card')).backgroundColor).toBe('#C0261B');
    expect(ui.queryByTestId('sts-gradient')).toBeNull();
  });
  it('"a day" and "Why?" are glass chips (16 % white, 22 % white rim), and Why? stays a 40 pt target', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    for (const id of ['sts-per-day', 'why-sts']) expect(flat(ui.getByTestId(id))).toMatchObject({ backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.22)', borderRadius: 999 });
    expect(flat(ui.getByTestId('why-sts')).minHeight).toBe(40);
  });
});

describe('panels and section titles', () => {
  it('a Group: the shadow (Light) or hairline (dark) sits outside the view that clips its 14 pt corners', async () => {
    for (const pref of ['light', 'dark'] as const) {
      const ui = await render(<ThemeProvider preference={pref}><Group title="Accounts" testID="grp"><Text testID="row">x</Text></Group></ThemeProvider>);
      const clip = ui.getByTestId('row').parent!;
      expect(flat(clip as never)).toMatchObject({ overflow: 'hidden', borderRadius: 14 });
      const outer = flat(clip.parent as never);
      expect(outer.borderRadius).toBe(14);
      if (pref === 'light') expect(outer).toMatchObject({ shadowOpacity: 0.07, shadowRadius: 8 });
      else expect(outer).toMatchObject({ borderWidth: 1, borderColor: dark.border });
      expect(outer.overflow).toBeUndefined();
      // the title: 15 pt semibold in the text colour, sentence case
      const title = ui.getByText('Accounts');
      expect(flat(title)).toMatchObject({ fontSize: 15, lineHeight: 20, color: pref === 'light' ? light.text : dark.text });
      expect(flat(title).textTransform).toBeUndefined();
      await ui.unmount();
    }
  });
  it('a Card title is the same: 15 pt, text colour, no capitals', async () => {
    const ui = await render(<ThemeProvider preference="light"><Card title="This week"><Text>x</Text></Card></ThemeProvider>);
    expect(flat(ui.getByText('This week'))).toMatchObject({ fontSize: 15, color: light.text });
    expect(flat(ui.getByText('This week')).textTransform).toBeUndefined();
  });
});
