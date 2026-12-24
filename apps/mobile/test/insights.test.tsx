import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDashboard, computeSafeToSpend } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
const mockLock = jest.fn();
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null, biometric: { enabled: false, label: '' }, lock: mockLock, wipe: jest.fn() }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() }, demo: true }),
}));

import { router } from 'expo-router';
import Insights from '../app/insights';
import SettingsTab from '../app/(tabs)/settings';
import { HomeView } from '../src/features/Home';
import { InsightsProvider } from '../src/state/insights';
import { takeTx } from '../src/state/nav';
import { INSIGHTS_NOW, INSIGHTS_TODAY, insightsWorkspace } from '../../../packages/insights/test/fixtures/workspace';

/**
 * Phase 6B on mobile (component tests in Node; not a simulator or a device). Fixture and hand-worked values:
 * packages/insights/test/fixtures/workspace.ts.
 */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); }); // detection runs just after the first paint
const show = async () => {
  const ui = await render(<InsightsProvider key="1"><Insights /></InsightsProvider>);
  await settle();
  return ui;
};
const card = (ui: Awaited<ReturnType<typeof show>>, payee: string) => ui.getAllByTestId('insight').find((r) => within(r).queryByText(payee))!;

/** Phase 28: a finding's figures, reasons and other choices are under its More. */
const more = (el: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(el); });
const moreOf = (ui: Awaited<ReturnType<typeof show>>, payee: string) => more(within(card(ui, payee)).getByTestId('insight-why-toggle'));

describe('Insights (mobile)', () => {
  beforeEach(() => { mockData = insightsWorkspace(); (router.push as jest.Mock).mockClear(); });

  it('reached from the Settings tab (the app\'s list of other screens)', async () => {
    const ui = await render(<SettingsTab />);
    const row = ui.getByTestId('settings-insights');
    expect(within(row).getByText('Insights')).toBeTruthy();
    await act(async () => { fireEvent.press(row); });
    expect(router.push).toHaveBeenCalledWith('/insights');
  });

  it('Likely and Possible listed separately with the detector\'s facts; neutral wording', async () => {
    const ui = await show();
    expect(ui.queryByTestId('insights-loading')).toBeNull();
    expect(within(ui.getByTestId('insights-likely')).getAllByTestId('insight')).toHaveLength(2);
    expect(within(ui.getByTestId('insights-possible')).getAllByTestId('insight')).toHaveLength(2);
    const gym = card(ui, 'City Gym');
    expect(within(ui.getByTestId('repeated')).getAllByTestId('insight')).toHaveLength(4);
    expect(ui.getByText('Repeated payments · 4')).toBeTruthy();
    // closed: the plain sentence and one button; the rest is under More
    expect(within(gym).getByTestId('insight-line')).toHaveTextContent('$45.00 every month. Last paid Nov 3.');
    expect(within(gym).queryByTestId('insight-amount')).toBeNull();
    expect(within(gym).queryByTestId('insight-dismiss')).toBeNull();
    await moreOf(ui, 'City Gym');
    await moreOf(ui, 'Lunch Club');
    expect(within(gym).getByText('Likely')).toBeTruthy();
    expect(within(gym).getByTestId('insight-amount')).toHaveTextContent('$45.00', { exact: false });
    expect(within(gym).getByTestId('insight-frequency')).toHaveTextContent('Every month', { exact: false });
    expect(within(gym).getByTestId('insight-last')).toHaveTextContent('Tue, Nov 3', { exact: false });
    expect(within(gym).getByTestId('insight-count')).toHaveTextContent('4', { exact: false });
    const lunch = card(ui, 'Lunch Club');
    expect(within(lunch).getByTestId('insight-line')).toHaveTextContent('Every week, $12.00 to $15.50, typically $13.00. Last paid Nov 6.');
    expect(within(lunch).getByText('Possible')).toBeTruthy();
    expect(within(lunch).getByTestId('insight-amount')).toHaveTextContent('$12.00 to $15.50, typically $13.00', { exact: false });
    expect(within(card(ui, 'Mobile Carrier')).getByTestId('insight-scheduled')).toHaveTextContent('May already be in your schedule as “Phone”. Check Planning before adding anything.', { exact: false });
    expect(ui.getByTestId('insights-basis')).toHaveTextContent('Based only on what you have recorded or imported. A finding doesn’t mean anything is wrong.');
    await more(ui.getByTestId('insights-how'));
    await more(ui.getByTestId('insights-about'));
    expect(ui.getByTestId('insights-boundary')).toHaveTextContent('Insights never change your balances', { exact: false });
    expect(ui.getByTestId('insights-already-scheduled')).toHaveTextContent('4 other repeated payees are not listed', { exact: false });
    expect(ui.getByTestId('insights-intro')).toHaveTextContent('Clarity looks only at what you have recorded or imported', { exact: false });
    expect(JSON.stringify(ui.toJSON())).not.toMatch(/subscription|\bbills?\b/i);
  });

  it('currencies stay separate: the euro payee is marked and shown in euros', async () => {
    const ui = await show();
    const eur = card(ui, 'Musikdienst');
    expect(within(eur).getByTestId('insight-currency')).toBeTruthy();
    expect(within(eur).getByText('Amounts in EUR')).toBeTruthy();
    await moreOf(ui, 'Musikdienst');
    expect(within(eur).getByTestId('insight-amount')).toHaveTextContent('€10.99', { exact: false });
    expect(within(card(ui, 'City Gym')).queryByTestId('insight-currency')).toBeNull();
  });

  it('why, the supporting payments, and opening one of them', async () => {
    const ui = await show();
    const gym = card(ui, 'City Gym');
    await act(async () => { fireEvent.press(within(gym).getByTestId('insight-why-toggle')); });
    expect(within(gym).getByTestId('insight-why')).toHaveTextContent('4 recorded payments to City Gym, about a month apart (31, 30, 31 days between them)', { exact: false });
    const rows = within(gym).getAllByTestId('insight-evidence-row');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Nov 3 · Everyday Checking · $45.00', { exact: false });
    await act(async () => { fireEvent.press(rows[0]!); });
    expect(router.push).toHaveBeenCalledWith('/transaction'); // Phase 51: its page to read; Edit is on it
    const id = mockData.transactions.find((t) => t.merchant === 'City Gym' && t.date === '2026-11-03')!.id;
    expect(takeTx()).toBe(id);
  });

  it('dismiss for this session: hidden, counted, restorable; nothing stored or recalculated', async () => {
    const before = JSON.stringify(mockData);
    const e = engineInput(mockData, INSIGHTS_TODAY);
    const sts = computeSafeToSpend(e).cents;
    const dash = JSON.stringify(buildDashboard(e));
    const ui = await show();
    expect(ui.getByTestId('insights-dismiss-note')).toHaveTextContent('doesn’t delete any transaction or change any figure', { exact: false });
    await moreOf(ui, 'City Gym');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss insight: City Gym')); });
    expect(ui.queryByText('City Gym')).toBeNull();
    expect(ui.getByTestId('insights-restore')).toHaveTextContent('Show 1 dismissed', { exact: false });
    for (const p of ['Musikdienst', 'Lunch Club', 'Mobile Carrier']) { await moreOf(ui, p); await act(async () => { fireEvent.press(ui.getByLabelText(`Dismiss insight: ${p}`)); }); }
    expect(ui.getByTestId('insights-all-dismissed')).toBeTruthy();
    await act(async () => { fireEvent.press(ui.getByTestId('insights-restore')); });
    expect(ui.getAllByTestId('insight')).toHaveLength(4);
    expect(JSON.stringify(mockData)).toBe(before);
    expect(computeSafeToSpend(engineInput(mockData, INSIGHTS_TODAY)).cents).toBe(sts);
    expect(JSON.stringify(buildDashboard(engineInput(mockData, INSIGHTS_TODAY)))).toBe(dash);
  });

  it('a new session starts with nothing dismissed', async () => {
    const ui = await show();
    await moreOf(ui, 'City Gym');
    await act(async () => { fireEvent.press(ui.getByLabelText('Dismiss insight: City Gym')); });
    expect(ui.queryByText('City Gym')).toBeNull();
    // e.g. Clarity locks and unlocks: the provider (and its in-memory set) is replaced
    await ui.rerender(<InsightsProvider key="2"><Insights /></InsightsProvider>);
    await settle();
    expect(ui.getByText('City Gym')).toBeTruthy();
  });

  it('empty states: sample data alone (nothing new) and no history', async () => {
    mockData = buildDemoWorkspace(INSIGHTS_TODAY, INSIGHTS_NOW);
    const ui = await show();
    expect(ui.getByTestId('insights-none')).toHaveTextContent('No repeated payments found, apart from 4 already in your schedule');
    mockData = { ...mockData, transactions: [] };
    await ui.rerender(<InsightsProvider key="2"><Insights /></InsightsProvider>);
    await settle();
    expect(ui.getByTestId('insights-insufficient')).toHaveTextContent('Not enough history yet', { exact: false });
  });

  it('Home: one quiet line only when there are insights; it opens Insights', async () => {
    const open = jest.fn();
    const a = { explain: jest.fn(), open, add: jest.fn() };
    const ui = await render(<HomeView data={mockData} today={INSIGHTS_TODAY} backup={{ due: false, reason: null }} actions={a} insightCount={4} />);
    // Phase 11B: a link row in its own group (the words unchanged; "View Insights" is in the spoken label)
    expect(ui.getByTestId('home-insights')).toHaveTextContent('4 repeated payments found in your records', { exact: true });
    await act(async () => { fireEvent.press(within(ui.getByTestId('home-insights')).getByLabelText('4 repeated payments found in your records. View Insights')); });
    expect(open).toHaveBeenCalledWith('/insights');
    await ui.rerender(<HomeView data={mockData} today={INSIGHTS_TODAY} backup={{ due: false, reason: null }} actions={a} />);
    expect(ui.queryByTestId('home-insights')).toBeNull();
  });

  // last: fake timers hold detection back, so the first paint shows the loading state
  it('loading state while detection runs', async () => {
    jest.useFakeTimers();
    const ui = await render(<InsightsProvider><Insights /></InsightsProvider>);
    expect(ui.getByTestId('insights-loading')).toHaveTextContent('Checking your recorded transactions…');
    await act(async () => { jest.runOnlyPendingTimers(); });
    expect(ui.queryByTestId('insights-loading')).toBeNull();
    expect(ui.getAllByTestId('insight')).toHaveLength(4);
    jest.useRealTimers();
  });
});
