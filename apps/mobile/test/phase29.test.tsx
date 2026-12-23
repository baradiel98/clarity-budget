import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockSession = { startDemo: jest.fn(async () => undefined), createVault: jest.fn(async () => undefined), restore: jest.fn(async () => undefined) };
jest.mock('../src/state/session', () => ({ useSession: () => mockSession }));

import { cameraAt, cameraPath } from '../src/features/StarterFilm';
import { Welcome } from '../src/features/Welcome';
import { SpendingRing } from '../src/ui/Charts';
import { setReducedMotionForTests } from '../src/ui/motion';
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

/** The test setup's animation thread ends everything after 16 ms. This one takes the time it was given and knows where it is. */
function realAnimationThread() {
  type Run = { t0: number; ms: number; to: number; tag: number; timer: ReturnType<typeof setTimeout>; end: (r: { finished: boolean }) => void };
  const native = NativeModules.NativeAnimatedModule, runs = new Map<number, Run>(), held = new Map<number, number>();
  const where = (r: Run) => Math.min(1, (Date.now() - r.t0) / r.ms) * r.to;
  const spies = [
    jest.spyOn(native, 'startAnimatingNode').mockImplementation(((id: number, tag: number, config: { frames?: number[]; toValue: number }, end: Run['end']) => {
      const ms = ((config.frames?.length ?? 1) * 1000) / 60;
      runs.set(id, { t0: Date.now(), ms, to: config.toValue, tag, end, timer: setTimeout(() => { runs.delete(id); held.set(tag, config.toValue); end({ finished: true }); }, ms) });
    }) as never),
    jest.spyOn(native, 'stopAnimation').mockImplementation(((id: number) => { const r = runs.get(id); if (r) { clearTimeout(r.timer); runs.delete(id); held.set(r.tag, where(r)); r.end({ finished: false }); } }) as never),
    jest.spyOn(native, 'getValue').mockImplementation(((tag: number, got: (v: number) => void) => got(held.get(tag) ?? 0)) as never),
  ];
  return () => spies.forEach((x) => x.mockRestore());
}

describe('the starter page', () => {
  let restore: (() => void) | null = null;
  beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-11-13T10:00:00') }); });
  afterEach(() => { restore?.(); restore = null; setReducedMotionForTests(true); jest.useRealTimers(); });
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

  it('opens still; Play shows the tour, which ends on the live card with the sun rising; a touch ends the rise (Phase 34)', async () => {
    setReducedMotionForTests(false);
    restore = realAnimationThread();
    const ui = await open();
    const pass = async (ms: number) => { for (let t = 0; t < ms; t += 50) await act(async () => { jest.advanceTimersByTime(50); }); };
    const balance = () => ui.getByTestId('sky-balance', { includeHiddenElements: true });
    const cards = () => ['next', 'ring', 'budgets'].map((id) => ui.queryByTestId(`film-${id}`, { includeHiddenElements: true }) !== null);
    await pass(4000);
    expect(balance()).toHaveTextContent(/Balance now/); // nothing moves by itself
    expect(cards()).toEqual([false, false, false]);

    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Play a short tour' })); });
    await pass(6000);
    expect(ui.getByRole('button', { name: 'Stop the tour' })).toBeTruthy();
    expect(cards()).toEqual([true, true, true]);
    expect(ui.queryByTestId('film-next')).toBeNull(); // pictures only: hidden from screen readers
    await pass(5000);
    expect(ui.getByRole('button', { name: 'Play a short tour' })).toBeTruthy();
    expect(cards()).toEqual([false, false, false]);
    await pass(3500);
    expect(balance()).toHaveTextContent(/Thu, Dec 3/);
    expect(ui.getByTestId('sky-day')).toHaveTextContent(/Projected end of day, estimates included\.\s*Swipe the sky/);
    await act(async () => { fireEvent(ui.getByTestId('sky-slider'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } }); });
    await pass(1000);
    expect(balance()).toHaveTextContent(/Wed, Dec 2/);
    expect(ui.getByTestId('sky-day')).not.toHaveTextContent(/Swipe the sky/);
  });

  it('Stop ends the tour with the sun on today; under Reduce Motion there is no tour', async () => {
    setReducedMotionForTests(false);
    restore = realAnimationThread();
    const ui = await open();
    const pass = async (ms: number) => { for (let t = 0; t < ms; t += 50) await act(async () => { jest.advanceTimersByTime(50); }); };
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Play a short tour' })); });
    await pass(3000);
    await act(async () => { fireEvent.press(ui.getByRole('button', { name: 'Stop the tour' })); });
    await pass(200);
    expect(ui.queryByTestId('film-ring', { includeHiddenElements: true })).not.toBeNull(); // on its way back, not gone at once
    await pass(4000);
    expect(ui.getByRole('button', { name: 'Play a short tour' })).toBeTruthy();
    expect(ui.queryByTestId('film-ring', { includeHiddenElements: true })).toBeNull();
    expect(ui.getByTestId('sky-balance', { includeHiddenElements: true })).toHaveTextContent(/Balance now/);
    await ui.unmount();
    setReducedMotionForTests(true);
    const still = await open();
    expect(still.getByTestId('timeline')).toBeTruthy();
    expect(still.queryByRole('button', { name: 'Play a short tour' })).toBeNull();
  });

  it('the camera: each card fills the picture in turn, and the whole board fits in it', () => {
    const path = cameraPath(340, 330), at = (ms: number) => cameraAt(path, ms);
    expect(path.at.every((t, i) => i === 0 || t > path.at[i - 1]!)).toBe(true);
    expect([at(0), at(2500), at(4500), at(6500), at(10600)]).toEqual([{ x: 0, y: 0, s: 1 }, { x: -384, y: 0, s: 1 }, { x: -384, y: -374, s: 1 }, { x: 0, y: -374, s: 1 }, { x: 0, y: 0, s: 1 }]);
    const wide = at(8800);
    expect(wide.x).toBeGreaterThan(0);
    expect(wide.x + (2 * 340 + 44) * wide.s).toBeLessThan(340);
    expect(wide.y + (2 * 330 + 44) * wide.s).toBeLessThan(330);
    // stopped on the way out: it is between the two
    expect(at(450).s).toBeGreaterThan(wide.s + 0.1);
    expect(at(450).s).toBeLessThan(0.9);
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
