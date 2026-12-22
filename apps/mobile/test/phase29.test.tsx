import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, within } from '@testing-library/react-native';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockSession = { startDemo: jest.fn(async () => undefined), createVault: jest.fn(async () => undefined), restore: jest.fn(async () => undefined) };
jest.mock('../src/state/session', () => ({ useSession: () => mockSession }));

import { Welcome } from '../src/features/Welcome';
import { SpendingRing } from '../src/ui/Charts';
import { VIZ } from '../src/ui/viz';
import { WeeklyBars } from '../src/ui/WeeklyBars';

/** Phase 29 on the phone app: component tests in Node, not a device. */
const flat = (style: unknown) => ([style].flat(Infinity) as (object | undefined)[]).reduce<Record<string, unknown>>((a, s) => ({ ...a, ...(s ?? {}) }), {});

describe('Reports weeks: one true scale from zero', () => {
  it('each bar’s width by hand; below zero has no bar; room is kept for the longest amount', async () => {
    const week = (from: string, to: string, cents: number | null, lastMonthCents: number) => ({ from: `2026-11-${from}`, to: `2026-11-${to}`, cents, lastMonthCents });
    const w = { weeks: [week('01', '07', 100000, 50000), week('08', '14', -500, 25000), week('15', '21', null, 0)], soFarCents: 99500, lastMonthLabel: { y: 2026, m: 10 } } as never;
    const ui = await render(<WeeklyBars w={w} currency="USD" today="2026-11-13" />);
    await act(async () => { fireEvent(ui.getByTestId('weekly-room'), 'layout', { nativeEvent: { layout: { width: 330.2 } } }); });
    // the longest amount is "$1,000.00", 9 characters: 12 + 9 × 9 = 93 at the usual text size. This test phone's
    // text is set to twice the size, which stops at 1.4 here: 130.2 kept, so 200 for the longest bar ($1,000)
    const widths = (id: string) => ui.getAllByTestId(id).map((e) => Math.round((flat(e.props.style).width as number) * 100) / 100);
    expect(widths('weekly-now')).toEqual([200, 0]);
    expect(widths('weekly-was')).toEqual([100, 50, 0]);
    expect(ui.getAllByTestId('weekly-row')[1]).toHaveTextContent('Nov 8–14so far−$5.00$250.00', { exact: true });
  });
});

describe('Where it went', () => {
  it('a category keeps its Spent colour on another tab; under half a percent is said as <1%', async () => {
    const slices = [{ id: 'b', name: 'B', cents: 99900, pct: 100 }, { id: 'new', name: 'New', cents: 100, pct: 0 }];
    const ui = await render(<SpendingRing share={{ slices, purchasesCents: 100000, spendingCents: 100000, refundsCents: 0 } as never} base={['a', 'b']} currency="USD" monthName="" centre="budgeted" pctOf="of the budget" note="n" />);
    const mark = (id: string) => flat(within(ui.getByTestId(`ring-${id}`)).getByTestId('ring-mark').props.style).backgroundColor;
    expect(mark('b')).toBe(VIZ.light.ring[1]);
    expect(mark('new')).toBe(VIZ.light.ring[0]);
    expect(ui.getByTestId('ring-new').props.accessibilityLabel).toBe('New, <1% of the budget, $1.00');
    expect(ui.queryByTestId('ring-more')).toBeNull();
  });

  it('the colours are the website’s', () => {
    const css = readFileSync(join(__dirname, '../../web/src/styles/daybreak.css'), 'utf8');
    const pair = (name: string) => new RegExp(`--${name}: light-dark\\((#\\w+), (#\\w+)\\)`).exec(css)!.slice(1);
    expect(pair('viz-now')).toEqual([VIZ.light.now, VIZ.dark.now]);
    expect(pair('viz-was')).toEqual([VIZ.light.was, VIZ.dark.was]);
    expect(pair('ring-rest')).toEqual([VIZ.light.rest, VIZ.dark.rest]);
    VIZ.light.ring.forEach((c, i) => expect(pair(`ring-${i + 1}`)).toEqual([c, VIZ.dark.ring[i]]));
  });
});

describe('the starter page', () => {
  beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-11-13T10:00:00') }); });
  afterEach(() => { jest.useRealTimers(); });
  const open = async () => { const ui = await render(<Welcome />); await act(async () => { jest.advanceTimersByTime(100); }); return ui; };

  it('a blue main button, the three actions, and Home’s own figure labelled as sample data', async () => {
    const ui = await open();
    expect(ui.getByText('Understand your money. Privately.')).toBeTruthy();
    expect(flat(ui.getByRole('button', { name: 'Get started' }).props.style).backgroundColor).toBe('#2559DB');
    const pre = ui.getByTestId('welcome-preview');
    expect(pre).toHaveTextContent(/Safe to SpendSample data/);
    expect(pre).toHaveTextContent(/\$2,421\.42/); // the same as Home with the sample data on Nov 13
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Explore sample data' })); });
    expect(mockSession.startDemo).toHaveBeenCalledTimes(1);
    expect(mockSession.createVault).not.toHaveBeenCalled();
  });

  it('how the data stays private is one tap away', async () => {
    const ui = await open();
    expect(ui.queryByText('No server holds your finances.')).toBeNull();
    await act(async () => { fireEvent.press(ui.getByTestId('welcome-privacy')); });
    expect(ui.getByTestId('welcome-privacy').props.accessibilityState).toEqual({ expanded: true });
    expect(ui.getByText('No server holds your finances.')).toBeTruthy();
    expect(ui.getByText(/Your data lives only on this device/)).toBeTruthy();
  });

  it('Get started asks for a passphrase and Restore a backup for a file; Back returns', async () => {
    const ui = await open();
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Get started' })); });
    expect(ui.getByText('Create your passphrase')).toBeTruthy();
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Back' })); });
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Restore a backup' })); });
    expect(ui.getByRole('button', { name: 'Choose backup file' })).toBeTruthy();
  });
});
