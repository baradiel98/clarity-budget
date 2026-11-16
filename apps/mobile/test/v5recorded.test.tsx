import { act, fireEvent, render } from '@testing-library/react-native';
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
import Explain from '../app/explain';
import { setExplain, takeExplain } from '../src/state/nav';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Visual V5 on mobile (component tests in Node; not a device). Sample data, today Fri, Nov 13, 2026: the combined view's
 * today row and Day details say the recorded balance ($2,871.23) already includes recorded transactions and lead to
 * Transactions; one account's view keeps its per-transaction history and gets neither.
 */
describe('Planning · recorded-balance clarity (mobile, V5)', () => {
  beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); (router.push as jest.Mock).mockClear(); (router.back as jest.Mock).mockClear(); });

  it('combined: the note on today only; its link and Day details\' link open Transactions; amounts unchanged', async () => {
    const before = JSON.stringify(mockData);
    const ui = await render(<Planning />);
    expect(ui.getAllByTestId('tl-recorded-note')).toHaveLength(1);
    expect(ui.getByTestId('tl-recorded-note')).toHaveTextContent("Start already includes every transaction you've recorded through today.", { exact: false });
    await act(async () => { fireEvent.press(ui.getByTestId('tl-recorded-link')); });
    expect(router.push).toHaveBeenCalledWith('/transactions');
    await act(async () => { fireEvent.press(ui.getByLabelText('Day details: Fri, Nov 13, All spendable cash')); });
    const ex = takeExplain()!;
    expect(ex.link).toEqual({ label: 'View transactions', to: 'transactions' });
    expect(ex.lines.map((l) => [l.label, l.cents])).toEqual([['Current recorded balance', 287123], ['End of day', 287123]]);
    expect(ex.lines[0]!.note).toBe("Includes every transaction you've recorded through today on your spendable accounts. To see them one by one, open Transactions.");
    // a later day: no note and no link
    await act(async () => { fireEvent.press(ui.getByLabelText('Day details: Wed, Nov 18, All spendable cash')); });
    expect(takeExplain()!.title).toBe('Wed, Nov 18 · All spendable cash');
    expect(takeExplain()!.link).toBeUndefined();
    setExplain(ex);
    const screen = await render(<Explain />);
    await act(async () => { fireEvent.press(screen.getByTestId('explain-link')); });
    expect(router.back).toHaveBeenCalled();
    expect(router.push).toHaveBeenLastCalledWith('/transactions');
    expect(JSON.stringify(mockData)).toBe(before);
  });

  it('one account: no note and no link; today lists each recorded transaction', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((opts, cb) => cb(opts.options.indexOf('Everyday Checking')));
    const ui = await render(<Planning />);
    await act(async () => { fireEvent.press(ui.getByTestId('ledger-scope')); });
    expect(ui.queryAllByTestId('tl-recorded-note')).toHaveLength(0);
    await act(async () => { fireEvent.press(ui.getByLabelText('Day details: Fri, Nov 13, Everyday Checking')); });
    const ex = takeExplain()!;
    expect(ex.link).toBeUndefined();
    expect(ex.lines.filter((l) => (l.note ?? '').startsWith('Recorded')).length).toBeGreaterThanOrEqual(11);
    sheet.mockRestore();
  });
});
