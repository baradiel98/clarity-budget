import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { DESTINATIONS, TERMS, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
const mockNavigateToTab = jest.fn();
let mockTabIndex = 2;
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: mockTabIndex, routes: ROUTES }, navigateToTab: mockNavigateToTab });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' }, lock: jest.fn(), wipe: jest.fn() }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
}));

import { router } from 'expo-router';
import TabsLayout from '../app/(tabs)/_layout';
import MoreTab from '../app/(tabs)/settings';
import { HomeView, type HomeActions } from '../src/features/Home';
import { SubScreen } from '../src/ui/SubScreen';
import { TopActions } from '../src/ui/Screen';
import { T } from '../src/ui/Text';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 8F on mobile (component tests in Node; not a simulator or a device): Ask Clarity, Insights and Clarity Capture
 * are reachable from the fourth tab, now named "More" as on the web's compact bar; Home leads with Safe to Spend, with
 * Ask and Capture as two small actions above it; Insights gets one entry only when it has findings.
 */
const text = (n: unknown): string => (n == null ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(text).join('') : text((n as { children?: unknown }).children));

beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); (router.push as jest.Mock).mockClear(); });

describe('tab bar', () => {
  it('Phase 11A: Home, Transactions, Budget, Planning and Reports; the current tab is selected and each opens its screen', async () => {
    mockTabIndex = 2; // Budget
    const ui = await render(<TabsLayout />);
    const tabs = ui.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual([TERMS.tabs.home, TERMS.tabs.transactions, 'Budget', TERMS.tabs.planning, 'Reports']);
    expect(tabs.map((t) => t.props.accessibilityState)).toEqual([{ selected: false }, { selected: false }, { selected: true }, { selected: false }, { selected: false }]);
    await act(async () => { fireEvent.press(tabs[3]!); });
    expect(mockNavigateToTab).toHaveBeenLastCalledWith('planning-k');
    await act(async () => { fireEvent.press(tabs[4]!); });
    expect(mockNavigateToTab).toHaveBeenLastCalledWith('reports-k');
    await ui.unmount();
    // Phase 23: Add is in the header of every tab page
    const top = await render(<TopActions title="Budget" />);
    await act(async () => { fireEvent.press(top.getByLabelText(TERMS.addTransaction)); });
    expect(router.push).toHaveBeenLastCalledWith('/add');
    await top.unmount();
  });

  it('Phase 10L: on More (a page without a tab) no tab is selected and there is no lens; More is a top-right button', async () => {
    mockTabIndex = 5; // settings (More)
    const ui = await render(<TabsLayout />);
    expect(ui.getAllByRole('tab').map((t) => t.props.accessibilityState)).toEqual([{ selected: false }, { selected: false }, { selected: false }, { selected: false }, { selected: false }]);
    expect(ui.queryByTestId('tab-lens')).toBeNull();
    await ui.unmount();
    const top = await render(<TopActions />);
    // Phase 25b (Clear, the default): More on the left, then Ask, Capture and Add
    expect(top.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
    for (const [label, path] of [['Ask Clarity', '/ask'], ['More', '/settings']] as const) {
      await act(async () => { fireEvent.press(top.getByLabelText(label)); });
      expect(router.push).toHaveBeenLastCalledWith(path);
    }
  });
});

describe('More tab', () => {
  it('Ask Clarity, Insights and Clarity Capture first, with what each does; then Settings with every former row', async () => {
    const ui = await render(<MoreTab />);
    expect(ui.getAllByRole('header').map((h) => text(h.props.children))).toEqual(['More', 'Settings']);
    for (const [id, d] of [['more-ask', DESTINATIONS.ask], ['settings-insights', DESTINATIONS.insights], ['more-capture', DESTINATIONS.capture]] as const) {
      expect(within(ui.getByTestId(id)).getByText(d.title)).toBeTruthy();
      expect(within(ui.getByTestId(id)).getByText(d.subtitle)).toBeTruthy();
    }
    expect(ui.queryByText('Repeated payments in your records')).toBeNull(); // the old, partial description
    for (const t of ['Accounts', 'Categories', 'Preferences', 'Security', 'Backup & export', TERMS.importStatement, 'Import history', TERMS.privacyCenter, 'Self-test', 'Lock now', 'Delete all data']) expect(ui.getByText(t)).toBeTruthy();
    for (const [id, path] of [['more-ask', '/ask'], ['settings-insights', '/insights'], ['more-capture', '/capture']] as const) {
      await act(async () => { fireEvent.press(ui.getByTestId(id)); });
      expect(router.push).toHaveBeenLastCalledWith(path);
    }
  });
});

describe('Home', () => {
  const actions = (): HomeActions => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
  const home = (a: HomeActions, insightCount?: number) => render(<HomeView data={mockData} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={a} insightCount={insightCount} />);
  const order = (ui: Awaited<ReturnType<typeof home>>, ids: string[]) => { const json = JSON.stringify(ui.toJSON()); return ids.map((id) => json.indexOf(`"testID":"${id}"`)); };

  it('Phase 10L: Home leads with Safe to Spend (Ask and Capture are the top-right buttons, not on Home); then Next up and the balances', async () => {
    const a = actions();
    const ui = await home(a);
    for (const id of ['home-actions', 'home-ask', 'capture-launch', 'home-ask-line']) expect(ui.queryByTestId(id)).toBeNull();
    expect(ui.queryByText('Tell Clarity what you spent. We’ll organize it for you.')).toBeNull();
    await act(async () => { fireEvent.press(ui.getByTestId('balance-details-toggle')); });
    const [sts, up, acc, bal] = order(ui, ['safe-to-spend', 'upcoming', 'accounts-card', 'recorded-balance']);
    expect([sts! > -1, sts! < up!, up! < acc!, acc! < bal!]).toEqual([true, true, true, true]);
  });

  it('Insights: no entry without findings; with findings one link row after everything else (Phase 23)', async () => {
    const a = actions();
    const none = await home(a, 0);
    expect(none.queryByTestId('home-insights')).toBeNull();
    await none.unmount();
    const ui = await home(a, 1);
    expect(ui.getByTestId('home-insights')).toHaveTextContent('1 repeated payment found in your records', { exact: true });
    const [sts, up, bud, bank, ins] = order(ui, ['safe-to-spend', 'upcoming', 'home-budget', 'bank-today', 'home-insights']);
    expect([sts!, up!, bud!, bank!].every((x) => x > -1 && x < ins!)).toBe(true);
    await act(async () => { fireEvent.press(within(ui.getByTestId('home-insights')).getByLabelText('1 repeated payment found in your records. View Insights')); });
    expect(a.open).toHaveBeenCalledWith('/insights');
  });
});

describe('Back on sub-screens', () => {
  it('"Back to More" by default (screens listed under More); just "Back" for screens reached from several places', async () => {
    const more = await render(<SubScreen title="Accounts"><T>x</T></SubScreen>);
    expect(more.getByLabelText('Back to More')).toBeTruthy();
    await more.unmount();
    const any = await render(<SubScreen title="Ask Clarity" backLabel={null}><T>x</T></SubScreen>);
    expect(any.getByLabelText('Back')).toBeTruthy();
    expect(any.queryByLabelText(/Back to/)).toBeNull();
  });
});
