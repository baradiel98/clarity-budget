import { act, fireEvent, render } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import { TX_PLANNED_NOT_INCLUDED, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-19', pendingRecoveryKey: null }),
  useRun: () => jest.fn(),
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import Transactions from '../app/(tabs)/transactions';
import { buildMixedCurrencyWorkspace } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 8A on mobile (component test in Node, not a device): each row in its own account's currency; the totals add up
 * the base currency (USD) only and name what they leave out. Hand-calculated values: packages/data/test/fixtures/mixed-currency.ts.
 * Phase 9A (audit M1): like the web, the totals count recorded rows only (dated today or earlier); planned rows are listed
 * and named under the totals. (Before 9A the mobile totals included the planned Nov 25 purchase: $305.00.)
 */
const NOTE = 'Not included: 1 EUR account. Amounts in other currencies aren’t converted or added to USD totals.';
/** The three totals as shown (income and spending unsigned, net signed): each must be on screen exactly once. */
const totals = (ui: Awaited<ReturnType<typeof render>>, income: string, spending: string, net: string) => {
  for (const s of [income, spending, net]) expect(ui.getAllByText(s)).toHaveLength(1);
};

describe('mobile Transactions with USD and EUR accounts', () => {
  it('This month: totals USD only (EUR never added); the note names the EUR account', async () => {
    mockData = buildMixedCurrencyWorkspace();
    const ui = await render(<Transactions />);
    // USD: income 2,000.00; spending 120 + 90 − 20 + 45 = 235.00 (the Nov 25 purchase is planned); net 1,765.00
    // (all accounts together would be income 5,000.00 and spending 510.00; with the planned purchase: 305.00)
    totals(ui, '$2,000.00', '$235.00', '+$1,765.00');
    for (const wrong of ['$5,000.00', '$510.00', '$305.00', '€235.00', '+$4,490.00']) expect(ui.queryByText(wrong)).toBeNull();
    expect(ui.getByTestId('tx-planned-note').props.children).toBe(TX_PLANNED_NOT_INCLUDED(1));
    expect(ui.getByTestId('tx-currency-note').props.children).toBe(NOTE);
  });

  it('each row in its own account’s currency (searches keep the list short enough to render every row)', async () => {
    mockData = buildMixedCurrencyWorkspace();
    const ui = await render(<Transactions />);
    const search = async (q: string) => { await act(async () => { fireEvent.changeText(ui.getByLabelText('Search transactions'), q); }); };
    const rows: [string, string[], string[]][] = [
      ['Markt', ['−€200.00', '+€50.00'], ['−$200.00', '+$50.00']], // EUR purchase and its refund
      ['Kaufhaus', ['−€100.00'], ['−$100.00']], // EUR split
      ['Gehalt', ['+€3,000.00'], ['+$3,000.00']],
      ['Café', ['−€25.00'], ['−$25.00']], // EUR pending
      ['Market', ['−$120.00', '+$20.00', '−$70.00'], ['−€120.00']], // USD purchase, refund, planned
      ['Superstore', ['−$90.00'], ['−€90.00']], // USD split
    ];
    for (const [q, shown, never] of rows) {
      await search(q);
      for (const x of shown) expect([q, ui.getAllByText(x).length > 0]).toEqual([q, true]);
      for (const x of never) expect([q, ui.queryByText(x)]).toEqual([q, null]);
    }
  });

  it('Last month: USD October only (income 1,000.00, spending 80.00, net 920.00); the EUR October purchase is named, not added', async () => {
    mockData = buildMixedCurrencyWorkspace();
    const ui = await render(<Transactions />);
    await act(async () => { fireEvent.press(ui.getByRole('radio', { name: 'Last month' })); });
    totals(ui, '$1,000.00', '$80.00', '+$920.00');
    expect(ui.getByText('−€60.00')).toBeTruthy();
    expect(ui.getByTestId('tx-currency-note').props.children).toBe(NOTE);
  });

  it('a search showing only USD rows has no note; one showing only EUR rows has a note and USD totals of zero (never EUR amounts)', async () => {
    mockData = buildMixedCurrencyWorkspace();
    const ui = await render(<Transactions />);
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Search transactions'), 'Bistro'); });
    // Bistro −45.00 (pending, USD): spending 45.00, net −45.00 (the net and the row show the same text)
    expect(ui.getAllByText('$45.00')).toHaveLength(1);
    expect(ui.getAllByText('−$45.00')).toHaveLength(2);
    expect(ui.queryByTestId('tx-currency-note')).toBeNull();
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Search transactions'), 'Markt'); });
    expect(ui.getAllByText('$0.00')).toHaveLength(3); // USD income, spending and net: nothing in USD matches
    expect(ui.queryByText('$150.00')).toBeNull(); // 200 − 50 in EUR is never shown as dollars
    expect(ui.getByTestId('tx-currency-note').props.children).toBe(NOTE);
  });

  it('USD-only sample data: no note, totals as before', async () => {
    mockData = buildDemoWorkspace('2026-11-19', Date.UTC(2026, 10, 19));
    const ui = await render(<Transactions />);
    expect(ui.queryByTestId('tx-currency-note')).toBeNull();
    expect(ui.queryByText(/€/)).toBeNull();
  });
});
