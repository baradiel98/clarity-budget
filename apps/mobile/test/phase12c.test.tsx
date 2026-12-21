import { act, fireEvent, render, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { buildDemoWorkspace } from '@clarity/data';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);

import { HomeView } from '../src/features/Home';
import { ThemeProvider } from '../src/ui/theme';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 12C (owner-approved combined design) on mobile: component tests in Node, not a device.
 * Hand-checked (sample data, Fri, Nov 13, 2026): Safe to Spend $2,421.42 over 49 days → $49.41 a day; pace flag
 * "$176.75 under"; a Short by (Jan 10, 2027) has no "a day" and a red card.
 */
const actions = () => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
const bg = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) as { backgroundColor?: string } | undefined)?.backgroundColor;

describe('Home, combined design', () => {
  it('the blue Safe to Spend card: a day, Why?, Can I afford this? (white text)', async () => {
    const a = actions();
    const ui = await render(<HomeView data={data} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={a} />);
    const card = ui.getByTestId('sts-card');
    expect(bg(card)).toBe('#2457D6');
    expect(within(card).getByTestId('sts-per-day')).toHaveTextContent('$49.41 a day', { exact: true });
    // the whole figure is white, the smaller cents too (they used to stay dark on the blue)
    const fig = within(card).getByTestId('safe-to-spend');
    const col = (el: { props: { style?: unknown } } | null) => (StyleSheet.flatten(el?.props.style as never) as { color?: string } | undefined)?.color;
    const cents = within(fig).getByText('.42');
    expect(col(cents)).toBe('#FFFFFF');
    let outer = cents.parent;
    while (outer && !(typeof outer.type === 'string' && outer.type === 'Text')) outer = outer.parent;
    expect(col(outer as never)).toBe('#FFFFFF');
    await act(async () => { fireEvent.press(within(card).getByLabelText('Why this number? Safe to Spend')); });
    expect(a.explain).toHaveBeenCalledTimes(1);
    expect(within(card).getByTestId('why-sts')).toHaveTextContent('Why?', { exact: true });
    await act(async () => { fireEvent.press(within(card).getByTestId('home-afford')); });
    expect(a.open).toHaveBeenCalledWith('/afford');
  });

  it('dark: a deeper blue, still white text', async () => {
    const ui = await render(<ThemeProvider preference="dark"><HomeView data={data} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} /></ThemeProvider>);
    expect(bg(ui.getByTestId('sts-card'))).toBe('#1F48B8'); // Phase 18: the web's Phase 17 dark hero (#1F48B8 → #142F7E)
  });

  it('a shortfall: the card turns red, no "a day"', async () => {
    const ui = await render(<HomeView data={data} today="2027-01-10" backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getByTestId('safe-to-spend')).toHaveTextContent('Short by$1,294.98');
    expect(bg(ui.getByTestId('sts-card'))).toBe('#C0261B');
    expect(ui.queryByTestId('sts-per-day')).toBeNull();
  });

  it('Phase 23: the pace chart is on Budget (phase13.test.tsx), not on Home', async () => {
    const ui = await render(<HomeView data={data} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.queryByTestId('home-budget-pace')).toBeNull();
    expect(ui.queryByTestId('pace-flag')).toBeNull();
  });

  it('budget rows: five, each what is left', async () => {
    const ui = await render(<HomeView data={data} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={actions()} />);
    expect(ui.getAllByTestId('home-budget-row').map((r) => r.props.accessibilityLabel)).toEqual([
      'Groceries: $333.55 left, $116.45 of $450.00 spent',
      'Dining out: $129.90 left, $50.10 of $180.00 spent',
      'Transport: $131.80 left, $48.20 of $180.00 spent',
      'Shopping: $75.50 left, $24.50 of $100.00 spent',
      'Entertainment: $50.00 left, $0.00 of $50.00 spent',
    ]);
  });
});
