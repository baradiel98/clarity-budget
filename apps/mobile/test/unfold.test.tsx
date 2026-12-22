/**
 * Phase 31: how things open, close, slide and glow on the phone. Component tests in Node with a fake clock, not a device.
 * Expected values are worked by hand from the heights and positions given to the layout events.
 */
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../src/state/session', () => ({ useSession: () => ({ phase: { kind: 'ready', demo: false }, today: '2026-11-13' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
import { act, fireEvent, render } from '@testing-library/react-native';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { markFresh } from '@clarity/data';
import { Glow } from '../src/ui/Glow';
import { setReducedMotionForTests } from '../src/ui/motion';
import { Segmented } from '../src/ui/Segmented';
import { ToastProvider, useToast } from '../src/ui/Toast';
import { LeavingRows, Unfold, withLeaving } from '../src/ui/Unfold';

const HIDDEN = { includeHiddenElements: true } as const;
const flat = (el: { props: Record<string, unknown> }) => StyleSheet.flatten(el.props.style as never) as Record<string, any>;
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const layout = (el: Parameters<typeof fireEvent>[0], l: Record<string, number>) => act(async () => { await fireEvent(el, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0, ...l } } }); });
const Part = ({ open, onClosed }: { open: boolean; onClosed?: () => void }) => <View testID="host"><Unfold open={open} onClosed={onClosed} gap={10}><Text>$1,551.57</Text></Unfold></View>;
/** The moving view and the measured one inside it. */
const outer = (ui: { getByTestId: (id: string) => any }) => ui.getByTestId('host').children[0];
const inner = (ui: { getByTestId: (id: string) => any }) => outer(ui).children[0];

afterEach(() => { jest.useRealTimers(); setReducedMotionForTests(true); });

describe('motion on', () => {
  const realTiming = Animated.timing;
  let timing: jest.SpyInstance;
  beforeEach(() => {
    setReducedMotionForTests(false);
    jest.useFakeTimers();
    timing = jest.spyOn(Animated, 'timing').mockImplementation((v, cfg) => realTiming(v, { ...cfg, useNativeDriver: false }));
  });
  afterEach(() => timing.mockRestore());

  it('opens from nothing to its own height with its text complete, then rests as an ordinary view; closing keeps it until it is shut', async () => {
    const onClosed = jest.fn();
    const ui = await render(<Part open={false} onClosed={onClosed} />);
    expect(ui.queryByText('$1,551.57', HIDDEN)).toBeNull();
    await ui.rerender(<Part open onClosed={onClosed} />);
    expect(ui.getByText('$1,551.57')).toBeTruthy(); // complete from the first frame
    expect(flat(outer(ui)).height).toBe(0);
    await layout(inner(ui), { height: 200 });
    await wait(120);
    const mid = flat(outer(ui));
    expect(mid.height).toBeGreaterThan(0);
    expect(mid.height).toBeLessThan(200);
    expect(mid.marginTop).toBeLessThan(0); // the parent's gap grows with it
    await wait(600);
    expect(flat(outer(ui))?.height).toBeUndefined(); // at rest: free to change
    expect(onClosed).not.toHaveBeenCalled();
    await ui.rerender(<Part open={false} onClosed={onClosed} />);
    expect(ui.queryByText('$1,551.57')).toBeNull(); // already out of reach for a screen reader
    expect(ui.getByText('$1,551.57', HIDDEN)).toBeTruthy(); // still drawn while it closes
    expect(outer(ui).props.pointerEvents ?? flat(outer(ui)).pointerEvents).toBe('none');
    await wait(600);
    expect(ui.queryByText('$1,551.57', HIDDEN)).toBeNull();
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('pressed again half-way it turns back, and an empty part never stays stuck', async () => {
    const ui = await render(<Part open={false} />);
    await ui.rerender(<Part open />);
    await layout(inner(ui), { height: 200 });
    await wait(100);
    await ui.rerender(<Part open={false} />);
    await wait(50);
    await ui.rerender(<Part open />);
    await wait(700);
    expect(ui.getByText('$1,551.57')).toBeTruthy();
    expect(flat(outer(ui))?.height).toBeUndefined();
    const empty = await render(<Part open={false} />);
    await empty.rerender(<Part open />); // no layout event ever comes
    await wait(200);
    expect(flat(outer(empty))?.height).toBeUndefined();
  });

  it('a row that is dealt with stays while it closes up, then is gone', async () => {
    const rows = (...k: string[]) => <LeavingRows rows={k.map((key) => ({ key, node: <Pressable testID="row"><Text>{key}</Text></Pressable> }))} />;
    const ui = await render(rows('a', 'b', 'c'));
    await ui.rerender(rows('a', 'c'));
    expect(ui.getAllByTestId('row')).toHaveLength(2); // what can be reached is right at once
    expect(ui.getAllByTestId('row', HIDDEN)).toHaveLength(3);
    await wait(800);
    expect(ui.getAllByTestId('row', HIDDEN)).toHaveLength(2);
    await ui.rerender(rows('a', 'b', 'c')); // Undo
    expect(ui.getAllByTestId('row')).toHaveLength(3);
  });

  it('a group closes with its last row in it, and what comes after an emptied list waits until it is shut', async () => {
    const list = (needs: string[], check: string[]) => {
      const group = (key: string, rows: string[]) => (rows.length ? [{ key, node: <View testID={key}><LeavingRows rows={rows.map((k) => ({ key: k, node: <Text testID="row">{k}</Text> }))} /></View> }] : []);
      return <LeavingRows gap={24} rows={[...group('needs', needs), ...group('check', check)]} empty={<Text>All caught up</Text>} />;
    };
    const ui = await render(list(['a'], ['b']));
    await ui.rerender(list([], ['b']));
    expect(ui.queryByTestId('needs')).toBeNull(); // out of reach at once
    expect(ui.getByText('a', HIDDEN)).toBeTruthy(); // still seen while the group closes
    await wait(800);
    expect(ui.queryByTestId('needs', HIDDEN)).toBeNull();
    await ui.rerender(list([], []));
    expect(ui.getByText('b', HIDDEN)).toBeTruthy();
    expect(ui.queryByText('All caught up')).toBeNull();
    await wait(800);
    expect(ui.queryByText('b', HIDDEN)).toBeNull();
    expect(ui.getByText('All caught up')).toBeTruthy();
  });

  it('the lit choice slides from one option to the other', async () => {
    const seg = (value: 'a' | 'b') => <Segmented label="Type" value={value} onChange={() => undefined} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />;
    const ui = await render(seg('a'));
    expect(ui.queryByTestId('segment-thumb', HIDDEN)).toBeNull();
    const [a, b] = ui.getAllByRole('radio');
    await layout(a!, { x: 3, width: 80 });
    await layout(b!, { x: 85, width: 120 });
    const thumb = () => flat(ui.getByTestId('segment-thumb', HIDDEN));
    expect([thumb().left, thumb().width]).toEqual([3, 80]);
    await ui.rerender(seg('b'));
    await wait(100);
    expect(thumb().left).toBeGreaterThan(3);
    expect(thumb().left).toBeLessThan(85);
    await wait(500);
    expect([thumb().left, thumb().width]).toEqual([85, 120]);
  });

  it('a toast slides up, and slides away before it goes', async () => {
    const Go = () => { const toast = useToast(); return <Pressable testID="go" onPress={() => toast({ message: 'Saved' })} />; };
    const ui = await render(<ToastProvider><Go /></ToastProvider>);
    await act(async () => { await fireEvent.press(ui.getByTestId('go')); });
    expect(ui.getByText('Saved')).toBeTruthy();
    await wait(1000);
    expect(ui.getByText('Saved')).toBeTruthy();
    await wait(4000);
    expect(ui.queryByText('Saved', HIDDEN)).toBeNull();
  });

  it('a row that was just saved is lit and fades; another row is not', async () => {
    markFresh(['new'], Date.now());
    const ui = await render(<><Glow id="new" /><Glow id="old" /></>);
    const lit = () => ui.getAllByTestId('tx-glow', HIDDEN);
    expect(lit()).toHaveLength(1);
    expect(flat(lit()[0]!).opacity).toBe(1);
    await wait(2400);
    expect(flat(lit()[0]!).opacity).toBeCloseTo(0, 2);
  });
});

it('Reduce Motion: everything is there, or gone, at once', async () => {
  const ui = await render(<Part open={false} />);
  await ui.rerender(<Part open />);
  expect(flat(outer(ui))?.height).toBeUndefined();
  await ui.rerender(<Part open={false} />);
  expect(ui.queryByText('$1,551.57', HIDDEN)).toBeNull();
  markFresh(['still'], Date.now());
  const g = await render(<Glow id="still" />);
  expect(flat(g.getByTestId('tx-glow', HIDDEN)).opacity).toBe(0);
});

it('withLeaving keeps a gone row after the one it followed', () => {
  const r = (s: string) => [...s].map((key) => ({ key, node: null }));
  const show = (before: string, now: string) => withLeaving(r(before), r(now)).map((x) => (x.gone ? `(${x.key})` : x.key)).join('');
  expect(show('abc', 'ac')).toBe('a(b)c');
  expect(show('abc', 'bc')).toBe('(a)bc');
  expect(show('abc', '')).toBe('(a)(b)(c)');
  expect(show('abcd', 'ad')).toBe('a(b)(c)d');
  expect(show('ab', 'xab')).toBe('xab');
});
