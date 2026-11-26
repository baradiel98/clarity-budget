import { render } from '@testing-library/react-native';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);

import { HomeView, type HomeActions } from '../src/features/Home';
import { buildMixedCurrencyWorkspace } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 9P (audit L1) on mobile: Home's recent transactions show each transaction's own account currency (USD base +
 * EUR accounts, today Thu, Nov 19, 2026). Same hand-written values as packages/data/test/home-recent-currency.test.ts.
 */
const actions = (): HomeActions => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });

it('mixed currencies in one recent list: € for EUR-account rows, $ for USD rows; transfers and refunds keep their signs', async () => {
  const ui = await render(<HomeView data={buildMixedCurrencyWorkspace()} today="2026-11-19" backup={{ due: false, reason: null }} actions={actions()} />);
  const rows = ui.getAllByTestId('recent-row');
  expect(rows).toHaveLength(6);
  const expected = ['−€25.00', '−$45.00', '€400.00', '$500.00', '+€50.00', '+$20.00'];
  rows.forEach((row, i) => expect(row).toHaveTextContent(expected[i]!, { exact: false }));
});
