import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { DESTINATIONS, TERMS, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
const mockNavigateToTab = jest.fn();
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'planning', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 3, routes: ROUTES }, navigateToTab: mockNavigateToTab });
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
  it('four tabs and Add; the fourth is "More" (not "Settings"), selected on that screen, and opens it', async () => {
    const ui = await render(<TabsLayout />);
    const tabs = ui.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual([TERMS.tabs.home, TERMS.tabs.transactions, TERMS.tabs.planning, 'More']);
    expect(tabs[3]!.props.accessibilityState).toEqual({ selected: true });
    expect(ui.getByLabelText(TERMS.addTransaction)).toBeTruthy();
    await act(async () => { fireEvent.press(tabs[3]!); });
    expect(mockNavigateToTab).toHaveBeenCalledWith('settings-k');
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

  it('Ask and Capture are two actions above Safe to Spend; the large Capture card and the small Ask line are gone', async () => {
    const a = actions();
    const ui = await home(a);
    const [acts, ask, cap, sts, bal] = order(ui, ['home-actions', 'home-ask', 'capture-launch', 'safe-to-spend', 'recorded-balance']);
    expect(acts).toBeGreaterThan(-1);
    expect([acts! < ask!, ask! < cap!, cap! < sts!, sts! < bal!]).toEqual([true, true, true, true]);
    expect(ui.queryByTestId('home-ask-line')).toBeNull();
    expect(ui.queryByText('Tell Clarity what you spent. We’ll organize it for you.')).toBeNull();
    expect(within(ui.getByTestId('home-ask')).getByText('Ask Clarity')).toBeTruthy();
    expect(within(ui.getByTestId('capture-launch')).getByText('Clarity Capture')).toBeTruthy();
    await act(async () => { fireEvent.press(ui.getByTestId('home-ask')); });
    await act(async () => { fireEvent.press(ui.getByTestId('capture-launch')); });
    expect((a.open as jest.Mock).mock.calls).toEqual([['/ask'], ['/capture']]);
    for (const id of ['home-ask', 'capture-launch']) expect(ui.getByTestId(id).props.accessibilityRole).toBe('button');
  });

  it('Insights: no entry without findings; with findings one entry after the forecast and before recent transactions', async () => {
    const a = actions();
    const none = await home(a, 0);
    expect(none.queryByTestId('home-insights')).toBeNull();
    await none.unmount();
    const ui = await home(a, 1);
    expect(within(ui.getByTestId('home-insights')).getByText('1 repeated payment found in your records.')).toBeTruthy();
    const [sts, month, ins] = order(ui, ['safe-to-spend', 'month-end', 'home-insights']);
    expect([sts! < ins!, month! < ins!]).toEqual([true, true]);
    expect(JSON.stringify(ui.toJSON()).indexOf('Recent transactions')).toBeGreaterThan(ins!);
    await act(async () => { fireEvent.press(within(ui.getByTestId('home-insights')).getByText('View Insights')); });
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
