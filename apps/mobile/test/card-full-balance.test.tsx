import { render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { FULL_BALANCE_COVERED, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-12-26', pendingRecoveryKey: null }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import Planning from '../app/(tabs)/planning';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';
import { openPlanning } from './openPlanning';

/**
 * Full-balance card payments on the same day pay the card debt once (fixed 2026-11-16); mobile component test in Node
 * (not a simulator or a device). Sample data viewed on Sat, Dec 26, 2026: the Nov 25 and Dec 25 "Card payment"s are
 * both overdue and counted today. The Nov 25 one pays the Visa's $253.41; the Dec 25 one is listed at $0.00 with its note.
 */
describe('Planning · full-balance card payments covered by an earlier one (mobile)', () => {
  beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });

  it('both stay listed (later purchases still owed and paid on Jan 25); the later one shows $0.00 and the note, never −$0.00; the catch-up row too', async () => {
    const ui = await render(<Planning />);
    await openPlanning(ui);
    const pays = ui.getAllByTestId('tl-item').filter((r) => within(r).queryByText('Card payment'));
    // today's two, then Jan 25 paying only what is charged after them (Streaming Dec 9 + Jan 9 = $30.98)
    expect(pays).toHaveLength(3);
    expect(within(pays[2]!).getByText('−$30.98')).toBeTruthy();
    expect(within(pays[0]!).getByText('−$253.41')).toBeTruthy();
    expect(within(pays[1]!).getByTestId('covered-earlier')).toHaveTextContent(FULL_BALANCE_COVERED);
    expect(within(pays[1]!).getByText('$0.00')).toBeTruthy();
    expect(JSON.stringify(ui.toJSON())).not.toContain('−$0.00');
    const catchUp = ui.getAllByTestId('catch-up-row').filter((r) => within(r).queryByText(new RegExp(FULL_BALANCE_COVERED)));
    expect(catchUp).toHaveLength(1);
    expect(within(catchUp[0]!).getByText('$0.00')).toBeTruthy();
  });
});
