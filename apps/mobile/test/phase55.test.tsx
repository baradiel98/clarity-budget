/**
 * Phase 55: the moments between, on the phone. Component tests in Node with a fake clock, not a device: they show that a
 * thing moves, where it ends, and that Reduce Motion is at once; not how smooth it is.
 */
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
import { act, fireEvent, render } from '@testing-library/react-native';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Button } from '../src/ui/Button';
import { DoneTick } from '../src/ui/DoneTick';
import { Liquid } from '../src/ui/Liquid';
import { Meter } from '../src/ui/Meter';
import { Settle } from '../src/ui/Money';
import { setReducedMotionForTests } from '../src/ui/motion';
import { Sky } from '../src/ui/Sky';
import { ThemeProvider } from '../src/ui/theme';
import { LeavingRows } from '../src/ui/Unfold';

const HIDDEN = { includeHiddenElements: true } as const;
const flat = (el: { props: Record<string, unknown> }) => StyleSheet.flatten(el.props.style as never) as Record<string, any>;
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const layout = (el: Parameters<typeof fireEvent>[0], l: Record<string, number>) => act(async () => { await fireEvent(el, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0, ...l } } }); });
const moves = (el: { props: Record<string, unknown> }, axis: string) => (flat(el).transform as Record<string, number>[]).filter((t) => axis in t).map((t) => t[axis]!);
const Rows = ({ keys }: { keys: string[] }) => <View testID="host"><LeavingRows gap={8} empty={<Text>Nothing left</Text>} rows={keys.map((k) => ({ key: k, node: <Text>{k}</Text> }))} /></View>;

const realTiming = Animated.timing;
let timing: jest.SpyInstance;
beforeEach(() => {
  setReducedMotionForTests(false);
  jest.useFakeTimers();
  timing = jest.spyOn(Animated, 'timing').mockImplementation((v, cfg) => realTiming(v, { ...cfg, useNativeDriver: false }));
});
afterEach(() => { timing.mockRestore(); jest.useRealTimers(); setReducedMotionForTests(true); });

describe('a button gives under the finger', () => {
  const size = (ui: any) => moves(ui.getByTestId('b'), 'scale')[0]!;
  it('eases to its held size and back, and still does what it is for', async () => {
    const onPress = jest.fn();
    const ui = await render(<Button title="Save" testID="b" onPress={onPress} />);
    expect(size(ui)).toBe(1);
    await act(async () => { await fireEvent(ui.getByTestId('b'), 'pressIn', {}); });
    await wait(30);
    expect(size(ui)).toBeLessThan(1);
    expect(size(ui)).toBeGreaterThan(0.98);
    await wait(200);
    expect(size(ui)).toBeCloseTo(0.98, 5);
    expect(flat(ui.getByTestId('b')).opacity).toBeCloseTo(0.85, 5);
    await act(async () => { await fireEvent(ui.getByTestId('b'), 'pressOut', {}); });
    await wait(400);
    expect(size(ui)).toBe(1);
    await act(async () => { await fireEvent.press(ui.getByTestId('b')); });
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it('switched off it stays faded; Reduce Motion: the held size at once', async () => {
    const ui = await render(<Button title="Save" testID="b" disabled />);
    expect(flat(ui.getByTestId('b')).opacity).toBe(0.45);
    await ui.unmount();
    setReducedMotionForTests(true);
    const still = await render(<Button title="Save" testID="b" />);
    await act(async () => { await fireEvent(still.getByTestId('b'), 'pressIn', {}); });
    expect(size(still)).toBeCloseTo(0.98, 5);
    expect(timing).not.toHaveBeenCalled();
  });
});

describe('a list that changes', () => {
  it('is simply there at first; a row that joins opens; what shows when nothing is left opens once the last row is shut', async () => {
    const ui = await render(<Rows keys={['a', 'b']} />);
    expect(flat(ui.getByTestId('host').children[0] as any)?.height).toBeUndefined();
    await ui.rerender(<Rows keys={['a', 'n', 'b']} />);
    const row = () => ui.getByText('n').parent!.parent! as any;
    expect(flat(row()).height).toBe(0);
    await layout(row().children[0], { height: 60 });
    await wait(100);
    expect(flat(row()).height).toBeGreaterThan(0);
    expect(flat(row()).height).toBeLessThan(60);
    expect(flat(row()).marginTop).toBeLessThan(0); // its gap opens with it
    await wait(600);
    expect(flat(row())?.height).toBeUndefined();
    await ui.rerender(<Rows keys={[]} />);
    expect(ui.queryByText('Nothing left')).toBeNull();
    expect(ui.getByText('n', HIDDEN)).toBeTruthy(); // still drawn while it closes
    await wait(600);
    await wait(600);
    expect(ui.getByText('Nothing left')).toBeTruthy();
    expect(ui.queryByText('n', HIDDEN)).toBeNull();
  });
  it('Reduce Motion: there and gone at once', async () => {
    setReducedMotionForTests(true);
    const ui = await render(<Rows keys={['a']} />);
    await ui.rerender(<Rows keys={['a', 'n']} />);
    expect(flat(ui.getByText('n').parent!.parent! as any)?.height).toBeUndefined();
    await ui.rerender(<Rows keys={[]} />);
    expect(ui.queryByText('a', HIDDEN)).toBeNull();
    expect(ui.getByText('Nothing left')).toBeTruthy();
  });
});

describe('levels and amounts', () => {
  it('a tile and a bar have their new size at once and move there from the old one', async () => {
    const Both = ({ pct }: { pct: number }) => <><Liquid pct={pct} color="#FF9A6E" index={0} /><Meter pct={pct} label="spent" testID="m" /></>;
    const ui = await render(<Both pct={30} />);
    await layout(ui.getByTestId('liquid', HIDDEN), { height: 200, width: 170 });
    await wait(3000);
    const fill = () => ui.getByTestId('liquid-fill', HIDDEN), bar = () => ui.getByTestId('m-fill', HIDDEN);
    expect(moves(fill(), 'translateY')).toEqual([0, 0]);
    moves(bar(), 'scaleX').forEach((x) => expect(x).toBeCloseTo(1, 9));
    await ui.rerender(<Both pct={60} />);
    expect(flat(fill()).height).toBe('60%');
    expect(flat(bar()).width).toBe('60%');
    await wait(40);
    const [, up] = moves(fill(), 'translateY'), [, wide] = moves(bar(), 'scaleX');
    expect(up).toBeGreaterThan(0); // still on its way up from 30 % (60 of 200 points lower)
    expect(up).toBeLessThan(60);
    expect(wide).toBeGreaterThan(0.5); // from half its new width
    expect(wide).toBeLessThan(1);
    await ui.rerender(<Both pct={80} />); // changed again on the way: 20 % (40 points) more to go, from where it was
    expect(moves(fill(), 'translateY')[1]).toBeCloseTo(up! + 40, 0);
    await wait(1000);
    expect(moves(fill(), 'translateY')[1]).toBe(0);
    expect(moves(bar(), 'scaleX')[1]).toBeCloseTo(1, 9);
    await ui.rerender(<Both pct={0} />); // an empty bar has no width to scale
    expect(moves(bar(), 'scaleX')).toHaveLength(1);
  });
  it('a headline figure settles only when it has changed, and is whole from the first frame', async () => {
    const At = ({ n }: { n: number }) => <View testID="host"><Settle on={n}><Text>{`$${n}.00`}</Text></Settle></View>;
    const ui = await render(<At n={5} />);
    const box = () => ui.getByTestId('host').children[0] as any;
    expect(flat(box()).opacity).toBe(1);
    await ui.rerender(<At n={5} />);
    expect(timing).not.toHaveBeenCalled();
    await ui.rerender(<At n={7} />);
    expect(ui.getByText('$7.00')).toBeTruthy();
    await wait(30);
    expect(flat(box()).opacity).toBeLessThan(1);
    await wait(400);
    expect(flat(box()).opacity).toBe(1);
  });
});

it('the finished tick: the ring, then the tick; whole at once under Reduce Motion', async () => {
  // the dash offset is how much is still undrawn (react-native-svg passes 0 on as null)
  const left = (ui: any) => { const seen: number[] = []; const walk = (n: any) => { if (n?.props?.strokeDasharray) seen.push(Number(n.props.strokeDashoffset)); (n?.children ?? []).forEach((c: any) => typeof c === 'object' && walk(c)); }; walk(ui.toJSON()); return seen; };
  const ui = await render(<DoneTick size={26} color="#0A5C3E" />);
  await wait(150);
  const [ring, tick] = left(ui);
  expect(ring).toBeGreaterThan(0);
  expect(ring).toBeLessThan(62.8);
  expect(tick).toBeCloseTo(8.5, 5); // it waits for the ring
  await wait(1000);
  expect(left(ui)).toEqual([0, 0]);
  await ui.unmount();
  setReducedMotionForTests(true);
  const still = await render(<DoneTick size={26} color="#0A5C3E" />);
  expect(left(still)).toEqual([0, 0]);
});

it('another colour fades in over the old sky, which then goes; at once under Reduce Motion', async () => {
  const At = ({ look }: { look: 'daybreak' | 'lagoon' }) => <ThemeProvider preference="light" look={look}><Sky /></ThemeProvider>;
  const layers = (ui: any) => ui.getByTestId('sky', HIDDEN).children as any[];
  const ui = await render(<At look="daybreak" />);
  expect(layers(ui).map((l) => flat(l).opacity)).toEqual([1]);
  await ui.rerender(<At look="lagoon" />);
  await wait(180);
  const mid = layers(ui).map((l) => flat(l).opacity);
  expect(mid).toHaveLength(2);
  expect(mid[0]).toBe(1);
  expect(mid[1]).toBeGreaterThan(0);
  expect(mid[1]).toBeLessThan(1);
  await wait(600);
  expect(layers(ui).map((l) => flat(l).opacity)).toEqual([1]);
  setReducedMotionForTests(true);
  await ui.rerender(<At look="daybreak" />);
  expect(layers(ui)).toHaveLength(1);
});
