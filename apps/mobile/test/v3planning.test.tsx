import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { computeSafeToSpend } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import { router } from 'expo-router';
import Planning from '../app/(tabs)/planning';
import { takeExplain } from '../src/state/nav';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';
import { openPlanning } from './openPlanning';

/**
 * Visual V3 on mobile (component tests in Node; not a simulator or a device). Sample data, today Fri, Nov 13, 2026.
 * The date opens Day details; each day's end-of-day balance is its main figure with the start (and, where Day details
 * shows one, the lowest point) beside it. Hand-worked ends for all spendable cash, each following from the one before:
 * Nov 13 $2,871.23 · Nov 18 −$91.40 → $2,779.83 · Nov 19 +$1,860.00 → $4,639.83 · Nov 22 −$65.00 → $4,574.83 ·
 * Nov 25 −$253.41 → $4,321.42 · Nov 30 −$250.00 → $4,071.42 · Dec 1 −$1,450.00 → $2,621.42 · Dec 3 +$1,860.00 → $4,481.42 ·
 * Dec 9 (charged to the card) $4,481.42 · Dec 17 +$1,860.00 → $6,341.42 · Dec 18 −$91.40 → $6,250.02 ·
 * Dec 22 −$65.00 → $6,185.02 · Dec 25 −$15.49 → $6,169.53 · Dec 31 −$250.00 (lowest $5,919.53) +$1,860.00 → $7,779.53.
 * (The Nov 25 card payment includes the Nov 11 coffee restored by the sample-data id fix: $5.75 more than before.)
 */
const ENDS = ['$2,871.23', '$2,779.83', '$4,639.83', '$4,574.83', '$4,321.42', '$4,071.42', '$2,621.42', '$4,481.42', '$4,481.42', '$6,341.42', '$6,250.02', '$6,185.02', '$6,169.53', '$7,779.53'];

describe('Planning · V3 ledger layout (mobile)', () => {
  beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); (router.push as jest.Mock).mockClear(); });

  it('the date opens Day details; no separate Day details link; figures as before; nothing changes', async () => {
    const before = JSON.stringify(mockData);
    const sts = computeSafeToSpend(engineInput(mockData, SAMPLE_TODAY)).cents;
    const ui = await render(<Planning />);
    await openPlanning(ui);
    expect(ui.getAllByTestId('tl-day-end').map((e) => e.props.accessibilityLabel)).toEqual(ENDS.map((v) => `Projected balance at end of day: ${v}`));
    expect(ui.queryAllByText('Day details')).toHaveLength(0);
    expect(ui.getAllByTestId('day-details')).toHaveLength(ENDS.length);
    expect(ui.getByTestId('tl-what')).toHaveTextContent("Tap a date to see Day details: how that day's balance is worked out.");
    const date = ui.getByLabelText('Day details: Wed, Nov 18, All spendable cash');
    expect(date.props.accessibilityRole).toBe('button');
    expect(within(date).getByText('Wed, Nov 18')).toBeTruthy();
    await act(async () => { fireEvent.press(date); });
    expect(router.push).toHaveBeenCalledWith('/explain');
    const ex = takeExplain()!;
    expect(ex.title).toBe('Wed, Nov 18 · All spendable cash');
    expect(ex.lines.find((l) => l.kind === 'result')!.cents).toBe(277983);
    expect(JSON.stringify(mockData)).toBe(before);
    expect(computeSafeToSpend(engineInput(mockData, SAMPLE_TODAY)).cents).toBe(sts);
  });

  it('start and lowest come from the same ledger as Day details; the lowest only where Day details shows it', async () => {
    const ui = await render(<Planning />);
    await openPlanning(ui);
    const days = ui.getAllByTestId('tl-day');
    const ranges = ui.getAllByTestId('tl-day-range');
    expect(days).toHaveLength(ENDS.length);
    expect(ranges[1]!.props.accessibilityLabel).toBe('Start of day: $2,871.23'); // Nov 18: lowest = end, not repeated
    expect(ranges[13]!.props.accessibilityLabel).toBe('Start of day: $6,169.53, Lowest during the day: $5,919.53'); // Dec 31
    expect(ui.getAllByTestId('tl-day-low')).toHaveLength(1);
    await act(async () => { fireEvent.press(ui.getByLabelText('Day details: Thu, Dec 31, All spendable cash')); });
    const ex = takeExplain()!;
    expect(ex.lines.find((l) => l.label === 'Lowest during the day')!.cents).toBe(591953);
  });

  it('items show their basis as text, one row each with the actions on it; What if… is on the forecast card', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    const ui = await render(<Planning />);
    await openPlanning(ui);
    const rows = ui.getAllByTestId('tl-item');
    const elec = rows.find((r) => within(r).queryByText('Electricity'))!;
    expect(within(elec).getByTestId('tl-status')).toHaveTextContent('Estimated');
    expect(elec.props.accessibilityHint).toBe('Opens actions for this item');
    const pay = rows.find((r) => within(r).queryByText('Paycheck'))!;
    expect(within(pay).getByTestId('tl-status')).toHaveTextContent('Expected');
    await act(async () => { fireEvent.press(elec); });
    expect(sheet.mock.calls[0]![0].options).toEqual(['Mark paid', 'Skip this one', 'Cancel']);
    sheet.mockRestore();
    await act(async () => { fireEvent.press(ui.getByTestId('whatif-entry')); });
    expect(router.push).toHaveBeenCalledWith('/what-if');
  });

  it('one account and a card: the same ledger figures; a card shows what is owed and no lowest point', async () => {
    let pick = 'Everyday Checking';
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((opts, cb) => cb(opts.options.indexOf(pick)));
    const ui = await render(<Planning />);
    await openPlanning(ui);
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    expect(ui.getByLabelText('Day details: Wed, Nov 18, Everyday Checking')).toBeTruthy();
    expect(ui.getAllByTestId('tl-day-range')[1]!.props.accessibilityLabel).toBe('Start of day: $2,871.23');
    expect(ui.getAllByTestId('tl-day-end')[1]!.props.accessibilityLabel).toBe('Projected balance at end of day: $2,779.83');
    pick = 'Visa Card';
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    // the sample's Visa owes $253.41 today
    expect(ui.getAllByTestId('tl-day-end')[0]).toHaveTextContent('Owed $253.41');
    expect(ui.getAllByTestId('tl-day-range')[0]).toHaveTextContent('Owed at start $253.41');
    expect(ui.queryAllByTestId('tl-day-low')).toHaveLength(0);
    sheet.mockRestore();
  });
});
