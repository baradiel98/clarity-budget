import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, MemoryAdapter, WorkspaceStore } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
let mockRun: (fn: (ctx: unknown) => unknown) => Promise<unknown> = async () => ({ ok: true });
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null, phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useRun: () => (fn: (ctx: unknown) => unknown) => mockRun(fn),
  useStore: () => ({ store: { undo: jest.fn(), data: mockData }, demo: false }),
}));

import { router } from 'expo-router';
import BalanceDayScreen from '../app/balance';
import Planning from '../app/(tabs)/planning';
import BudgetScreen from '../app/(tabs)/budget';
import RecurringForm, { setRecurringEdit } from '../app/recurring';
import { Onboarding } from '../src/features/Onboarding';
import { ToastProvider } from '../src/ui/Toast';
import { provider } from '../src/platform/crypto';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';
import { openPlanning } from './openPlanning';

/**
 * Phase 10M on mobile (component tests in Node; not a simulator or a device). Sample data, today Fri, Nov 13, 2026.
 * Hand-checked values (the same as apps/web/e2e/phase10m.spec.ts and packages/data/test/phase10m-*.test.ts):
 *   Balance by day, today: spendable cash $2,871.23 (Checking). Checking the days before: end of Nov 6 $2,971.76;
 *   Nov 7 Trader Joe's −$52.33 → $2,919.43; Nov 10 Shell −$48.20 → $2,871.23; Nov 13 no change → $2,871.23.
 *   Nov 19 (projected): Nov 18 Electricity (estimated) −$91.40 → $2,779.83; Nov 19 Paycheck +$1,860.00 → $4,639.83.
 *   Next paydays with a second paycheck ($1,450 on the 5th and 20th, keep the date): Nov 19 Paycheck, Nov 20 Wife's,
 *   Dec 3 Paycheck, Dec 5 Wife's (a Saturday, kept), Dec 17 Paycheck, Dec 20 Wife's (a Sunday, kept).
 *   Budget ring: Planned $960.00 (Groceries 450 → 47%); Left $720.75 (Groceries 333.55 → 46%).
 */
jest.setTimeout(60_000);
const sample = () => buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);

describe('Balance by day (mobile)', () => {
  beforeEach(() => { mockData = sample(); });

  it('today: recorded cash, each account, and the days before from what was recorded', async () => {
    const ui = await render(<BalanceDayScreen />);
    expect(ui.getByTestId('bd-kind')).toHaveTextContent(/Recorded/);
    expect(ui.getByTestId('bd-cash')).toHaveTextContent(/\$2,871\.?23/);
    expect(ui.getByTestId('bd-check')).toBeTruthy();
    // money in the bank only: checking and savings; the credit card (money owed) is not listed
    const accts = ui.getByTestId('bd-accounts');
    expect(accts).toHaveTextContent(/Everyday Checking.*\$2,871\.23.*Savings.*\$5,200\.00/);
    expect(accts).not.toHaveTextContent(/Visa/);
    expect(ui.getByTestId('bd-days')).toHaveTextContent(/^THE DAYS BEFORE|The days before/);
    expect(within(ui.getByTestId('bd-days')).getByText('Everyday Checking')).toBeTruthy();
    expect(ui.getByTestId('bd-start')).toHaveTextContent(/Nov 6.*\$2,971\.76/);
    const rows = ui.getAllByTestId('bd-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(/Nov 7.*Trader Joe.*−\$52\.33.*\$2,919\.43/);
    expect(rows[1]).toHaveTextContent(/Nov 10.*Shell.*−\$48\.20.*\$2,871\.23/);
    expect(rows[2]).toHaveTextContent(/Nov 13.*no change.*\$2,871\.23/);
  });

  it('a future day is projected from Planning (estimates marked); nothing is changed', async () => {
    const before = JSON.stringify(mockData);
    const ui = await render(<BalanceDayScreen />);
    for (let i = 0; i < 6; i++) await act(async () => { fireEvent.press(ui.getByLabelText('Next day')); });
    expect(ui.getByTestId('bd-date')).toHaveTextContent('Thu, Nov 19');
    expect(ui.getByTestId('bd-kind')).toHaveTextContent('ProjectedTodayNot recorded yet: what’s scheduled, estimates included.');
    expect(within(ui.getByTestId('bd-days')).getByText('Until then')).toBeTruthy();
    expect(ui.getByTestId('bd-cash')).toHaveTextContent(/\$4,639\.?83/);
    expect(ui.queryByTestId('bd-check')).toBeNull();
    const rows = ui.getAllByTestId('bd-row');
    expect(rows[0]).toHaveTextContent(/Nov 18.*Electricity \(estimated\).*−\$91\.40.*\$2,779\.83/);
    expect(rows[1]).toHaveTextContent(/Nov 19.*Paycheck.*\+\$1,860\.00.*\$4,639\.83/);
    expect(JSON.stringify(mockData)).toBe(before);
  });

  it('paying the card shows as money leaving checking: Nov 25 Card payment −$253.41 → $4,321.42 (as Planning)', async () => {
    const ui = await render(<BalanceDayScreen />);
    for (let i = 0; i < 13; i++) await act(async () => { fireEvent.press(ui.getByLabelText('Next day')); });
    expect(ui.getByTestId('bd-date')).toHaveTextContent('Thu, Nov 26');
    expect(ui.getByTestId('bd-accounts')).not.toHaveTextContent(/Visa/);
    const pay = ui.getAllByTestId('bd-row').find((r) => within(r).queryByText('Nov 25'))!;
    expect(pay).toHaveTextContent(/Nov 25.*Card payment.*−\$253\.41.*\$4,321\.42/);
  });

  it('before the balances were entered: not known, never guessed', async () => {
    const ui = await render(<BalanceDayScreen />);
    for (let i = 0; i < 70; i++) await act(async () => { fireEvent.press(ui.getByLabelText('Previous day')); });
    expect(ui.queryByTestId('bd-cash')).toBeNull();
    expect(ui.getByTestId('bd-cash-none')).toHaveTextContent('Not known for this day: it is before your accounts’ balances were entered.');
  });
});

describe('Two paychecks (mobile)', () => {
  const withWife = (): WorkspaceData => {
    const d = sample();
    const pay = d.recurring.find((r) => r.kind === 'income')!;
    return { ...d, recurring: [...d.recurring, { ...pay, id: 'rec_wife', name: 'Wife’s paycheck', schedule: { freq: 'twice_monthly', day1: 5, day2: 20 }, amount: { type: 'fixed', cents: 145000 }, weekendRule: 'none' }] };
  };

  it('Planning lists the next paydays of both, in date order; Add paycheck and Balance by day are there', async () => {
    mockData = withWife();
    (router.push as jest.Mock).mockClear();
    const ui = await render(<Planning />);
    await openPlanning(ui);
    const rows = within(ui.getByTestId('next-paydays')).getAllByTestId('payday-row');
    const want: [RegExp, RegExp, string][] = [
      [/Nov 19/, /Paycheck/, '$1,860.00'], [/Nov 20/, /Wife’s paycheck/, '$1,450.00'], [/Dec 3/, /Paycheck/, '$1,860.00'],
      [/Dec 5/, /Wife’s paycheck/, '$1,450.00'], [/Dec 17/, /Paycheck/, '$1,860.00'], [/Dec 20/, /Wife’s paycheck/, '$1,450.00'],
    ];
    expect(rows).toHaveLength(6);
    rows.forEach((r, i) => { expect(r).toHaveTextContent(want[i]![0]); expect(r).toHaveTextContent(want[i]![1]); expect(r).toHaveTextContent(new RegExp(want[i]![2].replace(/[$.]/g, '\\$&'))); if (i % 2 === 0) expect(r).not.toHaveTextContent(/Wife/); });
    await act(async () => { fireEvent.press(ui.getByTestId('plan-by-day')); });
    expect(router.push).toHaveBeenCalledWith('/balance');
    await act(async () => { fireEvent.press(ui.getByTestId('add-paycheck')); });
    expect(router.push).toHaveBeenCalledWith('/recurring');
  });

  it('the scheduled-item form: any two days, the next paydays shown before saving, the weekend rule applied', async () => {
    mockData = sample();
    let saved: unknown = null;
    mockRun = async () => { saved = true; return { ok: true }; };
    setRecurringEdit({ kind: 'income' });
    const ui = await render(<ToastProvider><RecurringForm /></ToastProvider>);
    await act(async () => { fireEvent.press(ui.getByText('Twice a month')); });
    expect(ui.getByText('First payday')).toBeTruthy();
    expect(ui.getByTestId('schedule-preview')).toHaveTextContent('Next paydays: Sun, Nov 15 · Tue, Dec 1 · Tue, Dec 15');
    await act(async () => { fireEvent.press(within(ui.getByTestId('twice-d1')).getByText('5th')); });
    await act(async () => { fireEvent.press(within(ui.getByTestId('twice-d2')).getByText('20th')); });
    expect(ui.getByTestId('schedule-preview')).toHaveTextContent('Next paydays: Fri, Nov 20 · Sat, Dec 5 · Sun, Dec 20');
    await act(async () => { fireEvent.press(ui.getByText('Friday before')); });
    expect(ui.getByTestId('schedule-preview')).toHaveTextContent('Next paydays: Fri, Nov 20 · Fri, Dec 4 · Fri, Dec 18');
    await act(async () => { fireEvent.press(within(ui.getByTestId('twice-d2')).getByText('5th')); });
    await act(async () => { fireEvent.changeText(ui.getByPlaceholderText('0.00'), '1450'); });
    await act(async () => { fireEvent.press(ui.getByTestId('recurring-save')); });
    expect(ui.getByTestId('recurring-error')).toHaveTextContent('Choose two different days.');
    expect(saved).toBeNull();
  });

  it('a bill twice a month says “date”, not “payday”', async () => {
    mockData = sample();
    setRecurringEdit({ kind: 'bill' });
    const ui = await render(<ToastProvider><RecurringForm /></ToastProvider>);
    await act(async () => { fireEvent.press(ui.getByText('Twice a month')); });
    expect(ui.getByText('First date')).toBeTruthy();
    expect(ui.queryByText('First payday')).toBeNull();
    expect(ui.getByTestId('schedule-preview')).toHaveTextContent(/^Next dates: /);
  });

  it('onboarding: “Add another paycheck” saves both, each with its own schedule and amount', async () => {
    const NOW = Date.UTC(2026, 10, 13, 15);
    const { store } = await WorkspaceStore.create(new MemoryAdapter(), provider, 'correct horse battery', { withRecoveryKey: false, now: NOW });
    mockData = store.data;
    mockRun = async (fn) => { const r = fn(store.ctx(NOW, '2026-11-13')) as { ops: never[] } | never[]; await store.apply(Array.isArray(r) ? r : r.ops); return { ok: true }; };
    const ui = await render(<Onboarding />);
    expect(ui.getByRole('header')).toHaveTextContent('How much is in your checking account today?');
    expect(ui.getByTestId('onb-today')).toHaveTextContent('Today, Fri, Nov 13');
    await act(async () => { fireEvent.press(ui.getByText('Continue')); });
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Amount of paycheck 1'), '1860'); });
    await act(async () => { fireEvent.press(ui.getByTestId('add-another-paycheck')); });
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Name of paycheck 1'), 'My paycheck'); });
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Name of paycheck 2'), 'Wife’s paycheck'); });
    const second = ui.getByTestId('pay-1');
    await act(async () => { fireEvent.press(within(second).getByText('Twice a month')); });
    await act(async () => { fireEvent.press(within(second).getAllByText('5th')[0]!); });
    await act(async () => { fireEvent.press(within(second).getAllByText('20th')[1]!); });
    expect(ui.getByTestId('pay-preview-1')).toHaveTextContent('Next paydays: Fri, Nov 20 · Sat, Dec 5 · Sun, Dec 20');
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Amount of paycheck 2'), '1450'); });
    await act(async () => { fireEvent.press(ui.getByText('Continue')); });
    await act(async () => { fireEvent.press(ui.getByText('Skip')); });
    const inc = store.data.recurring.filter((r) => r.kind === 'income').map((r) => [r.name, r.schedule, r.amount]);
    expect(inc).toEqual([
      ['My paycheck', { freq: 'weekly', interval: 2, anchor: '2026-11-20' }, { type: 'fixed', cents: 186000 }],
      ['Wife’s paycheck', { freq: 'twice_monthly', day1: 5, day2: 20 }, { type: 'fixed', cents: 145000 }],
    ]);
    // the balance entered is today's: the account opens today, so Balance by day knows nothing before it
    expect(store.data.accounts.map((a) => a.openingDate)).toEqual(['2026-11-13']);
  });
});

describe('Budget ring tabs (mobile)', () => {
  // Phase 35. November clockwise from the top: Rent to 302.8 degrees, Groceries to 327.2, …, the other two from 352.8 (see phase35-ring.spec.ts)
  it('a tap on a colour or a row puts the category in the centre; the same again, or the centre, brings the total back', async () => {
    mockData = sample();
    const ui = await render(<BudgetScreen />);
    const centre = () => ui.getByTestId('ring-centre');
    const tap = (deg: number, r = 0.85) => act(async () => { fireEvent.press(ui.getByTestId('ring-touch'), { nativeEvent: { locationX: 116 * (1 + Math.sin((deg * Math.PI) / 180) * r), locationY: 116 * (1 - Math.cos((deg * Math.PI) / 180) * r) } }); });
    expect(centre()).toHaveTextContent('$1,723.73spent in November', { exact: true });
    await tap(315);
    expect(centre()).toHaveTextContent('Groceries$116.457% of purchases', { exact: true });
    expect(ui.getByTestId('ring-cat_groceries').props.accessibilityState).toMatchObject({ selected: true });
    await tap(357);
    expect(centre()).toHaveTextContent('2 more categories$34.482% of purchases', { exact: true });
    await act(async () => { fireEvent.press(ui.getByTestId('ring-touch'), { nativeEvent: {} }); }); // a press without a place changes nothing
    expect(centre()).toHaveTextContent(/2 more categories/);
    await tap(0, 0);
    expect(centre()).toHaveTextContent('$1,723.73spent in November', { exact: true });
    await act(async () => { fireEvent.press(ui.getByTestId('ring-cat_housing')); });
    expect(centre()).toHaveTextContent('Rent & mortgage$1,450.0084% of purchases', { exact: true });
    await act(async () => { fireEvent.press(ui.getByTestId('ring-tab-planned')); }); // rent has no budget
    expect(centre()).toHaveTextContent('$960.00budgeted', { exact: true });
    await act(async () => { fireEvent.press(ui.getByTestId('ring-tab-spent')); });
    await act(async () => { fireEvent.press(ui.getByTestId('ring-cat_housing')); });
    expect(centre()).toHaveTextContent('$1,723.73spent in November', { exact: true });
  });
  it('Spent by default; Planned and Left show the budgets on the same ring', async () => {
    mockData = sample();
    const ui = await render(<BudgetScreen />);
    expect(ui.getByTestId('ring-tab-spent').props.accessibilityState).toMatchObject({ selected: true });
    expect(ui.getByTestId('ring-total')).toHaveTextContent('$1,723.73');
    await act(async () => { fireEvent.press(ui.getByTestId('ring-tab-planned')); });
    expect(ui.getByText('How it’s planned')).toBeTruthy();
    expect(ui.getByTestId('ring-total')).toHaveTextContent('$960.00');
    expect(ui.getByTestId('ring-centre')).toHaveTextContent(/budgeted/);
    expect(ui.getByTestId('ring-cat_groceries')).toHaveTextContent(/47%/);
    await act(async () => { fireEvent.press(ui.getByTestId('ring-tab-left')); });
    expect(ui.getByText('What’s left')).toBeTruthy();
    expect(ui.getByTestId('ring-total')).toHaveTextContent('$720.75');
    expect(ui.getByTestId('ring-centre')).toHaveTextContent(/left to spend/);
    expect(ui.getByTestId('ring-cat_groceries')).toHaveTextContent(/46%/);
  });
});

