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
import { Group, GroupRow } from '../src/ui/Group';
import { TopActions } from '../src/ui/Screen';
import { ThemeProvider } from '../src/ui/theme';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 18, revised by Phase 23 (component tests in Node; not a simulator or a device). Tab bar: every tab shows its icon
 * with its name under it, the current one bold and blue; Add is in the header. Safe to Spend: one flat blue card (light
 * #2457D6, dark #1F48B8), red on a shortfall. Sections are plain: a heading (18 pt bold) over rows, no box or shadow.
 */
const flat = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) ?? {}) as Record<string, unknown>;
const actions = () => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); (router.push as jest.Mock).mockClear(); });

describe('tab bar (Phase 23)', () => {
  it.each([[0, 'Home'], [1, 'Transactions'], [2, 'Budget'], [4, 'Reports']] as const)('on tab %i every tab shows its name under its icon, 12 pt; "%s" is bold and blue', async (index, name) => {
    mockTabIndex = index;
    const ui = await render(<TabsLayout />);
    const tabs = ui.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual([TERMS.tabs.home, TERMS.tabs.transactions, 'Budget', TERMS.tabs.planning, 'Reports']);
    const shown = ui.getAllByTestId('tab-current-label', { includeHiddenElements: true });
    expect(shown).toHaveLength(1);
    expect(shown[0]).toHaveTextContent(name, { exact: true });
    expect(flat(shown[0]!)).toMatchObject({ fontSize: 12, fontFamily: 'ui-rounded', fontWeight: '800', color: light.accent });
    expect(within(tabs[index]!).getByTestId('tab-current-label', { includeHiddenElements: true })).toBeTruthy();
    expect(tabs.map((t) => within(t).getByTestId(/^tab-(current-)?label$/, { includeHiddenElements: true }).props.children)).toEqual(['Home', 'Transactions', 'Budget', 'Planning', 'Reports']);
    for (const [i, t] of tabs.entries()) {
      expect(flat(t)).toMatchObject({ flexGrow: 1, minWidth: 44 });
      if (i !== index) expect(flat(within(t).getByTestId('tab-label', { includeHiddenElements: true }))).toMatchObject({ fontSize: 12, fontFamily: 'ui-rounded', fontWeight: '500', color: light.textSecondary });
    }
    await ui.unmount();
  });

  it('the solid bar draws no pill at rest; Add is in the header, 44 pt, and opens Add Transaction', async () => {
    mockTabIndex = 2;
    const ui = await render(<TabsLayout />);
    // the lens appears once the tabs report their size, at the current tab's width
    expect(ui.queryByTestId('tab-lens', { includeHiddenElements: true })).toBeNull();
    const tabs = ui.getAllByRole('tab');
    const widths = [52, 52, 118, 52, 52];
    let x = 6;
    await act(async () => { tabs.forEach((t, i) => { fireEvent(t, 'layout', { nativeEvent: { layout: { x, y: 6, width: widths[i], height: 52 } } }); x += widths[i]!; }); });
    const lens = ui.getByTestId('tab-lens', { includeHiddenElements: true });
    expect(flat(lens)).toMatchObject({ width: 118, backgroundColor: 'transparent' });
    expect(ui.queryByLabelText(TERMS.addTransaction)).toBeNull(); // not above the bar any more
    await ui.unmount();
    const top = await render(<TopActions title="Budget" />);
    const add = top.getByLabelText(TERMS.addTransaction);
    expect(flat(add)).toMatchObject({ width: 44, height: 44, borderRadius: 22, backgroundColor: light.text });
    await act(async () => { fireEvent.press(add); });
    expect(router.push).toHaveBeenCalledWith('/add');
    await top.unmount();
  });
});

describe('Safe to Spend', () => {
  it('light: one flat blue #2457D6 behind white text; "Can I afford this?" in the deep blue on white', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(light.hero).toBe('#2457D6');
    expect(flat(ui.getByTestId('sts-card'))).toMatchObject({ backgroundColor: '#2457D6', borderRadius: 20 });
    expect(ui.queryByTestId('sts-gradient')).toBeNull();
    const afford = ui.getByTestId('home-afford');
    expect(flat(afford)).toMatchObject({ backgroundColor: '#FFFFFF', borderRadius: 14 });
    expect(within(afford).getByText(TERMS.canIAfford)).toHaveStyle({ color: '#1A44B5' });
  });
  it('dark: #1F48B8, still "Can I afford this?" on white', async () => {
    const ui = await render(<ThemeProvider preference="dark"><HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} /></ThemeProvider>);
    expect(dark.hero).toBe('#1F48B8');
    expect(flat(ui.getByTestId('sts-card')).backgroundColor).toBe('#1F48B8');
    expect(flat(ui.getByTestId('home-afford')).backgroundColor).toBe('#FFFFFF');
  });
  it('a shortfall keeps the plain red card: no gradient', async () => {
    const ui = await render(<HomeView data={mockData} today="2027-01-10" backup={{ due: false, reason: null }} actions={actions()} />);
    expect(flat(ui.getByTestId('sts-card')).backgroundColor).toBe('#C0261B');
    expect(ui.queryByTestId('sts-gradient')).toBeNull();
  });
  it('"$49.41 a day" is bold white text and "Why?" a link with a 44 pt target', async () => {
    const ui = await render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(flat(ui.getByTestId('sts-per-day'))).toMatchObject({ color: '#FFFFFF', fontFamily: 'ui-rounded', fontWeight: '800' });
    expect(flat(ui.getByTestId('why-sts')).minHeight).toBe(44);
    expect(ui.getByText('Why?')).toHaveStyle({ textDecorationLine: 'underline', color: '#FFFFFF' });
  });
});

describe('panels and section titles', () => {
  it('a Group: a heading over plain rows, no box, outline or shadow, in both themes; rows are split by hairlines', async () => {
    for (const pref of ['light', 'dark'] as const) {
      const ui = await render(<ThemeProvider preference={pref}><Group title="Accounts" testID="grp"><GroupRow first testID="r1"><Text>x</Text></GroupRow><GroupRow testID="r2"><Text>y</Text></GroupRow></Group></ThemeProvider>);
      const box = flat(ui.getByTestId('grp'));
      for (const k of ['backgroundColor', 'borderWidth', 'shadowOpacity', 'borderRadius']) expect(box[k]).toBeUndefined();
      expect([flat(ui.getByTestId('r1')).borderTopWidth, flat(ui.getByTestId('r2')).borderTopWidth]).toEqual([0, 1]);
      expect(flat(ui.getByTestId('r2')).borderTopColor).toBe(pref === 'light' ? light.border : dark.border);
      // the title: 18 pt bold in the text colour, sentence case
      const title = ui.getByText('Accounts');
      expect(flat(title)).toMatchObject({ fontSize: 18, lineHeight: 24, fontFamily: 'ui-rounded', fontWeight: '800', color: pref === 'light' ? light.text : dark.text });
      expect(flat(title).textTransform).toBeUndefined();
      await ui.unmount();
    }
  });
  it('a Card title is the same: 18 pt, text colour, no capitals', async () => {
    const ui = await render(<ThemeProvider preference="light"><Card title="This week"><Text>x</Text></Card></ThemeProvider>);
    expect(flat(ui.getByText('This week'))).toMatchObject({ fontSize: 18, color: light.text });
    expect(flat(ui.getByText('This week')).textTransform).toBeUndefined();
  });
});
