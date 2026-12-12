/**
 * Phase 21b: the web's draw-in motion on the phone. Each chart keeps its final geometry in its props; only the dash
 * offset (SVG) or a scale moves. Expected values are worked by hand:
 *   gauge circle r = 26 → C = 2π·26 = 163.363; the 270° arc = 0.75·C = 122.522; half of it (cents 50 of base 100) = 61.261.
 */
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
import { act, render } from '@testing-library/react-native';
import { Animated, Text } from 'react-native';
import { Gauge, GrowUp } from '../src/ui/Charts';
import { Meter } from '../src/ui/Meter';
import { setReducedMotionForTests, useFollow } from '../src/ui/motion';

const num = (v: unknown): number => Number([v].flat()[0]);
const scale = (style: unknown, key: 'scaleX' | 'scaleY'): number => {
  const flat = ([style].flat(Infinity) as Array<Record<string, unknown> | undefined>).reduce<Record<string, unknown>>((a, s) => ({ ...a, ...(s ?? {}) }), {});
  const t = (flat.transform as Array<Record<string, number>> | undefined) ?? [];
  return t.find((x) => key in x)?.[key] ?? NaN;
};

afterEach(() => {
  jest.useRealTimers();
  setReducedMotionForTests(true); // back to the suite default (test/setup-motion.ts)
});

describe('motion on', () => {
  // Transforms and opacity ask for the native driver (UI thread), which jest cannot run; here the same timing runs on
  // the JS thread so its frames can be read. The request itself is checked in the last test of this block.
  const realTiming = Animated.timing;
  let timing: jest.SpyInstance;
  beforeEach(() => {
    setReducedMotionForTests(false);
    jest.useFakeTimers();
    timing = jest.spyOn(Animated, 'timing').mockImplementation((v, cfg) => realTiming(v, { ...cfg, useNativeDriver: false }));
  });
  afterEach(() => timing.mockRestore());

  it('the gauge sweeps in: its dash stays the final length, the offset runs from that length to 0', async () => {
    const ui = await render(<Gauge kind="in" label="Income" cents={5000} base={10000} currency="USD" icon={<Text>i</Text>} />);
    const fill = () => ui.getByTestId('gauge-fill', { includeHiddenElements: true });
    expect(num(fill().props.strokeDasharray)).toBeCloseTo(61.261, 2);
    expect(num(fill().props.strokeDashoffset)).toBeCloseTo(61.261, 2); // nothing drawn yet
    await act(async () => { await Promise.resolve(); });
    await act(async () => { jest.advanceTimersByTime(450); });
    const mid = num(fill().props.strokeDashoffset);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(61.261); // part way
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(num(fill().props.strokeDashoffset)).toBeCloseTo(0, 3); // fully drawn
    expect(num(fill().props.strokeDasharray)).toBeCloseTo(61.261, 2); // same final geometry throughout
  });

  it('a meter fill grows from the left; a week column grows up from its foot', async () => {
    const ui = await render(<><Meter pct={40} label="40% of the budget spent" testID="m" /><GrowUp index={0} testID="col" style={{ height: 10 }}><Text>x</Text></GrowUp></>);
    expect(scale(ui.getByTestId('m-fill', { includeHiddenElements: true }).props.style, 'scaleX')).toBe(0);
    expect(scale(ui.getByTestId('col').props.style, 'scaleY')).toBe(0);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(scale(ui.getByTestId('m-fill', { includeHiddenElements: true }).props.style, 'scaleX')).toBe(1);
    expect(scale(ui.getByTestId('col').props.style, 'scaleY')).toBe(1);
    expect(ui.getByTestId('m').props.accessibilityLabel).toBe('40% of the budget spent'); // the words never move
  });

  it('a later column starts 40 ms after the one before', async () => {
    const ui = await render(<><GrowUp index={0} testID="c0" style={{}}><Text>a</Text></GrowUp><GrowUp index={6} testID="c6" style={{}}><Text>b</Text></GrowUp></>);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(scale(ui.getByTestId('c0').props.style, 'scaleY')).toBeGreaterThan(0);
    expect(scale(ui.getByTestId('c6').props.style, 'scaleY')).toBe(0); // 6 × 40 = 240 ms delay
  });

  it('a followed value starts where it is (no motion on first show), then eases to a new target', async () => {
    function Probe({ to }: { to: number }) {
      const v = useFollow(to, { native: true });
      return <Animated.View testID="p" style={{ opacity: v }} />;
    }
    const ui = await render(<Probe to={1} />);
    expect(ui.getByTestId('p').props.style.opacity).toBe(1);
    await ui.rerender(<Probe to={0.28} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { jest.advanceTimersByTime(100); });
    const mid = ui.getByTestId('p').props.style.opacity as number;
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(0.28);
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(ui.getByTestId('p').props.style.opacity).toBeCloseTo(0.28, 5);
  });

  it('asks for the native driver for scales and opacity, not for SVG offsets; durations and delays as the web', async () => {
    await render(<><Gauge kind="in" label="Income" cents={1} base={2} currency="USD" icon={<Text>i</Text>} /><Meter pct={10} label="l" /><GrowUp index={6} style={{}}><Text>x</Text></GrowUp></>);
    await act(async () => { await Promise.resolve(); });
    const cfgs = timing.mock.calls.map(([, cfg]) => ({ native: cfg.useNativeDriver, duration: cfg.duration, delay: cfg.delay ?? 0 }));
    expect(cfgs).toEqual([
      { native: false, duration: 900, delay: 0 }, // gauge sweep (web g-sweep 900 ms)
      { native: true, duration: 700, delay: 0 }, // meter grow-x (web --motion-chart 700 ms)
      { native: true, duration: 700, delay: 240 }, // 7th column, 6 × 40 ms
    ]);
  });
});

describe('Reduce Motion', () => {
  it('draws everything at once: gauge offset 0, meter and column at full scale on the first frame', async () => {
    setReducedMotionForTests(true);
    const ui = await render(<><Gauge kind="out" label="Spending" cents={5000} base={10000} currency="USD" icon={<Text>o</Text>} /><Meter pct={40} label="l" testID="m" /><GrowUp index={3} testID="col" style={{}}><Text>x</Text></GrowUp></>);
    expect(num(ui.getByTestId('gauge-fill', { includeHiddenElements: true }).props.strokeDashoffset)).toBe(0);
    expect(scale(ui.getByTestId('m-fill', { includeHiddenElements: true }).props.style, 'scaleX')).toBe(1);
    expect(scale(ui.getByTestId('col').props.style, 'scaleY')).toBe(1);
  });

  it('when the setting is not known yet, it is asked once and then applied (jump, no animation)', async () => {
    setReducedMotionForTests(null);
    const spy = jest.spyOn(require('react-native').AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const ui = await render(<Meter pct={40} label="l" testID="m" />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(scale(ui.getByTestId('m-fill', { includeHiddenElements: true }).props.style, 'scaleX')).toBe(1);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('Where it went ring: the same segments as before, each starting at its own angle', () => {
  it('two slices (3000 and 1000 of 4000): lengths, gaps and start angles worked by hand', async () => {
    setReducedMotionForTests(true);
    const { SpendingRing } = require('../src/ui/Charts');
    const share = { purchasesCents: 4000, refundsCents: 0, spendingCents: 4000, slices: [{ id: 'a', name: 'A', cents: 3000, pct: 75 }, { id: 'b', name: 'B', cents: 1000, pct: 25 }] };
    const ui = await render(<SpendingRing share={share} colors={new Map()} icons={new Map()} currency="USD" monthName="November" />);
    const segs = ui.getAllByTestId('ring-seg', { includeHiddenElements: true });
    // circumference 2π·78 = 490.088; A = 0.75 of it = 367.566, B = 122.522. Round ends (width 18) and a 3 px gap take
    // 21 from each dash and push its start on by 10.5. A starts at 10.5 → −90° + 10.5/490.088·360° = −82.287°;
    // B starts at 367.566 + 10.5 = 378.066 → −90° + 277.713° = 187.713°, i.e. −172.287° (the angle the matrix gives).
    const angle = (m: number[]) => (Math.atan2(m[1]!, m[0]!) * 180) / Math.PI;
    expect(segs).toHaveLength(2);
    expect(num(segs[0]!.props.strokeDasharray)).toBeCloseTo(346.566, 2);
    expect(num(segs[1]!.props.strokeDasharray)).toBeCloseTo(101.522, 2);
    expect(angle(segs[0]!.props.matrix)).toBeCloseTo(-82.287, 2);
    expect(angle(segs[1]!.props.matrix)).toBeCloseTo(-172.287, 2);
    expect(segs.map((x) => num(x.props.strokeDashoffset))).toEqual([0, 0]); // fully drawn under Reduce Motion
    expect(segs.map((x) => x.props.strokeLinecap)).toEqual([1, 1]); // react-native-svg's code for 'round'
  });
});
