import { fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, buildHomeView } from '@clarity/data';
import { STATUS_HELP, UPCOMING_NOTE, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);

import { HomeView, type HomeActions } from '../src/features/Home';
// The same fixture the web e2e test and the engine test use (packages/data/test/fixtures).
import { HOME_SAMPLE as X, SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

const noBackup = { due: false, reason: null };
const actions = (): HomeActions => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
const show = (data: WorkspaceData, today = SAMPLE_TODAY, a = actions()) => render(<HomeView data={data} today={today} backup={noBackup} actions={a} />);
/** Phase 23: the recorded, month-end and lowest balances sit under "Balance details", closed until tapped. */
const showDetails = async (...p: Parameters<typeof show>) => {
  const ui = await show(...p);
  expect(ui.queryByTestId('month-end')).toBeNull();
  await fireEvent.press(ui.getByTestId('balance-details-toggle'));
  return ui;
};

describe('mobile Home shows the same figures as web (sample data, Nov 13, 2026)', () => {
  const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);

  it('headline figures and their explanations', async () => {
    const a = actions();
    const ui = await showDetails(data, SAMPLE_TODAY, a);
    expect(ui.getByTestId('month-end')).toHaveTextContent(X.monthEnd);
    expect(ui.getByTestId('month-end-delta')).toHaveTextContent(X.monthEndDelta);
    expect(ui.getByTestId('safe-to-spend')).toHaveTextContent(X.safeToSpend);
    expect(ui.getByTestId('sts-caption')).toHaveTextContent(X.safeToSpendThrough, { exact: true });
    expect(ui.getByTestId('sts-next')).toHaveTextContent(X.safeToSpendNext);
    // Safe to Spend's own low is on its card, named by its span (the date is shown once there)
    expect(ui.getByTestId('recorded-balance')).toHaveTextContent(X.recordedBalance);
    // Phase 23: the low point is named on the timeline, with its date and amount
    expect(ui.getByTestId('sts-low')).toHaveTextContent('Lowest Dec 1: $2,621.42', { exact: true });
    // Phase 11B: a list row (label, its date and span, then the amount), as the web Accounts group
    expect(ui.getByTestId('lowest')).toHaveTextContent(`Lowest balance this month${X.lowestSub}${X.lowest}`, { exact: false });
    // repeats are hidden: the lowest before next income is this month's low; end of today is the recorded balance
    expect(ui.queryByTestId('lowest-before-income')).toBeNull();
    expect(ui.queryByTestId('end-of-day')).toBeNull();
    // the long "after the low point" sentence moved into Safe to Spend's "Why this number?"
    expect(ui.queryByTestId('sts-after')).toBeNull();
    expect(ui.queryByText(X.safeToSpendAfterLow)).toBeNull();
    const view = buildHomeView(data, SAMPLE_TODAY);
    const v = view.dashboard;
    await fireEvent.press(ui.getByLabelText('Why this number? Lowest balance this month'));
    expect(a.explain).toHaveBeenNthCalledWith(1, v.lowestThroughMonthEnd.explanation);
    // Phase 11B: each "Why this number?" is an ⓘ beside the figure's name, spoken as "Why this number? <name>"
    await fireEvent.press(ui.getByLabelText('Why this number? Safe to Spend'));
    await fireEvent.press(ui.getByLabelText('Why this number? Current recorded balance'));
    await fireEvent.press(ui.getByLabelText('Why this number? Projected month-end balance'));
    expect(a.explain).toHaveBeenNthCalledWith(2, view.stsExplanation);
    expect(a.explain).toHaveBeenNthCalledWith(3, v.recordedBalanceExplanation);
    expect(view.stsExplanation.summary).toContain(X.safeToSpendAfterLow);
    expect(a.explain).toHaveBeenNthCalledWith(4, v.monthEnd.explanation);
  });

  it('the hierarchy (V2): Safe to Spend, then the recorded balance, then month-end (screen order)', async () => {
    const ui = await showDetails(data);
    const ids = ['safe-to-spend', 'recorded-balance', 'month-end'];
    const order = JSON.stringify(ui.toJSON());
    const at = ids.map((id) => order.indexOf(`"testID":"${id}"`));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((p, q) => p - q)).toEqual(at);
  });

  it('a shortfall (overdue bills, Jan 10, 2027): Short by, its low and the not-counted income stay on the card; repeats hidden', async () => {
    const ui = await showDetails(data, '2027-01-10');
    expect(ui.getByTestId('safe-to-spend')).toHaveTextContent('Short by$1,294.98');
    expect(ui.getByTestId('sts-caption')).toHaveTextContent('What is scheduled is more than your cash and reserve cover through Feb 28.', { exact: true }); // V2: no repeated date
    expect(ui.getByTestId('sts-low')).toHaveTextContent('Lowest Jan 10: −$1,094.98', { exact: true });
    expect(ui.getByTestId('sts-excluded')).toHaveTextContent('4 income items are not counted because the amount is estimated, unknown or not yet recorded.');
    for (const id of ['lowest', 'lowest-before-income', 'end-of-day']) expect(ui.queryByTestId(id)).toBeNull(); // all −$1,094.98 on Jan 10 (the two overdue full-balance card payments pay the Visa's $253.41 once)
    expect(ui.getByTestId('recorded-balance')).toHaveTextContent('$2,871.23');
  });

  it('Next up (Phase 23): what is still to come this month, its day, amount and status, what it leaves, and status help on request', async () => {
    const ui = await show(data);
    // the month's checklist runs through Nov 30 (X.upcomingUntil): 5 to come, three shown, then "2 more this month"
    expect(ui.getByText('Next up')).toBeTruthy();
    expect(X.upcomingUntil).toBe('Nov 30');
    expect(ui.getByTestId('upcoming-note')).toHaveTextContent(UPCOMING_NOTE, { exact: true });
    expect(ui.getAllByTestId('upcoming-row')).toHaveLength(3);
    expect(ui.getByTestId('next-up-more')).toHaveTextContent('2 more this month', { exact: true });
    await fireEvent.press(ui.getByTestId('next-up-more'));
    expect(ui.getByTestId('next-up-more')).toHaveTextContent('Show fewer', { exact: true });
    const rows = ui.getAllByTestId('upcoming-row');
    expect(rows).toHaveLength(X.upcoming.length);
    // by hand from $2,871.23: −91.40, +1,860.00, −65.00, −253.41, −250.00
    const day = ['Wed18', 'Thu19', 'Sun22', 'Wed25', 'Mon30'];
    const leaves = ['$2,779.83', '$4,639.83', '$4,574.83', '$4,321.42', '$4,071.42'];
    X.upcoming.forEach(([date, name, status, amount], i) => {
      const action = amount.startsWith('+') ? 'Tap to record as received.' : 'Tap to mark paid.';
      expect(within(rows[i]!).getByTestId('day-block', { includeHiddenElements: true })).toHaveTextContent(day[i]!, { exact: true });
      // the common "Expected" is only spoken; any other status is written beside the amount
      expect(rows[i]).toHaveTextContent(`${day[i]}${name}${amount}${status === 'Expected' || status === 'Scheduled' ? '' : status}${leaves[i]}`, { exact: true });
      expect(rows[i]!.props.accessibilityLabel).toContain(`${name}, ${date}. ${status}: `);
      expect(rows[i]!.props.accessibilityLabel).toContain(action);
      expect(rows[i]!.props.accessibilityLabel).toContain(`Leaves you with ${leaves[i]}.`);
    });
    expect(ui.queryByTestId('status-help')).toBeNull();
    await fireEvent.press(ui.getByText('What do these labels mean?'));
    const help = ui.getByTestId('status-help');
    expect(help).toHaveTextContent(STATUS_HELP.estimated(false), { exact: false });
    expect(help).toHaveTextContent(STATUS_HELP.expected(true), { exact: false });
    expect(help).toHaveTextContent(STATUS_HELP.expected(false), { exact: false });
  });

  it('Later · also counted in Safe to Spend: the Dec 1 rent is listed (Phase 4A)', async () => {
    const ui = await show(data);
    // Phase 11B: folded under the month's checklist; opens on request
    expect(ui.queryByTestId('upcoming-later')).toBeNull();
    expect(ui.getByTestId('upcoming-later-toggle')).toHaveTextContent('Later · also counted in Safe to Spend · through Dec 31', { exact: false });
    await fireEvent.press(ui.getByTestId('upcoming-later-toggle'));
    const later = ui.getByTestId('upcoming-later');
    const rows = ui.getAllByTestId('upcoming-later-row');
    expect(rows).toHaveLength(X.upcomingLater.length);
    X.upcomingLater.forEach(([date, name, amount], i) => expect(rows[i]).toHaveTextContent(`${date}${name}${amount}`));
    expect(later).toHaveTextContent(X.upcomingLaterMore, { exact: false });
  });

  it('Recent transactions are on Transactions, not on Home (Phase 23)', async () => {
    const ui = await show(data);
    expect(ui.queryByTestId('recent-row')).toBeNull();
    expect(ui.queryByTestId('recent-empty')).toBeNull(); // something is recorded
  });

  it('tapping an upcoming bill opens Add to mark it paid', async () => {
    const a = actions();
    const ui = await show(data, SAMPLE_TODAY, a);
    await fireEvent.press(ui.getAllByTestId('upcoming-row')[2]!);
    expect(a.add).toHaveBeenCalledWith(expect.objectContaining({ occurrenceName: 'Phone', amountCents: 6500 }));
  });
});

describe('mobile Home edge cases', () => {
  it('long names are never truncated; empty Upcoming and Recent say so', async () => {
    const base = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
    const long = 'Comcast Xfinity Internet, TV and Home Phone Bundle Monthly Payment';
    const data: WorkspaceData = { ...base, recurring: base.recurring.map((r) => (r.name === 'Phone' ? { ...r, name: long } : r)) };
    const ui = await show(data);
    const row = ui.getAllByTestId('upcoming-row').find((r) => within(r).queryByText(long))!;
    expect(within(row).getByText(long).props.numberOfLines).toBeUndefined();

    const empty: WorkspaceData = { ...base, recurring: [], transactions: [] };
    const ui2 = await showDetails(empty);
    expect(ui2.getByTestId('upcoming-empty')).toHaveTextContent('No bills, paychecks or planned expenses through Dec 31.'); // the Safe to Spend horizon (Phase 4A)
    expect(ui2.getByTestId('recent-empty')).toBeTruthy();
    expect(ui2.getByTestId('lowest-before-income')).toHaveTextContent('No income with a known amount is scheduled', { exact: false });
  });

  it('a seven-figure shortfall is shown in full (auto-fit, not cut)', async () => {
    const base = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
    const big = { ...base.recurring.find((r) => r.name === 'Phone')!, id: 'big', name: 'Mortgage', amount: { type: 'fixed' as const, cents: 123456789 } };
    const ui = await showDetails({ ...base, recurring: [...base.recurring, big] });
    const sts = ui.getByTestId('safe-to-spend');
    expect(sts).toHaveTextContent(/Short by\$\d,\d{3},\d{3}\.\d\d/); // seven figures, in full (the bill now counts in Nov and Dec)
    expect(ui.getByTestId('month-end').props.adjustsFontSizeToFit).toBe(true);
  });
});
