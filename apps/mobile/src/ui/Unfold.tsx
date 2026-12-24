import { ChevronDown } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Animated, View, type ViewStyle } from 'react-native';
import { EASE_OUT, MOTION, reduceMotion, stillNow, useDrawIn, useFollow } from './motion';

/**
 * Phase 31: the one way things open and close on the phone (the web's ui/Unfold.tsx). What is inside grows from its top edge
 * to its own height and shrinks back; while it is at rest it is an ordinary view, so its content can change freely, and
 * closed it is not there at all. The content is laid out in full from the first frame: only the opening around it moves,
 * so amounts are never drawn part-way. Under Reduce Motion it opens and closes at once.
 */
export function Unfold({ open, children, style, gap = 0, arrives = false, onClosed }: { open: boolean; /** New on a page that was already there: it opens instead of being there at once. */ arrives?: boolean; children: ReactNode | (() => ReactNode); style?: ViewStyle; /** The parent's `gap`, so the space above it grows too instead of jumping. */ gap?: number; onClosed?: () => void }) {
  const v = useRef(new Animated.Value(open && !arrives ? 1 : 0)).current;
  const [st, setSt] = useState({ open: open && !arrives, moving: false });
  const [h, setH] = useState(0);
  const closed = useRef(onClosed);
  useLayoutEffect(() => { closed.current = onClosed; });
  if (st.open !== open) setSt({ open, moving: !stillNow() });
  useEffect(() => { void reduceMotion(); }, []);
  const ready = !st.open || h > 0;
  useEffect(() => {
    const to = st.open ? 1 : 0;
    if (!st.moving) { v.setValue(to); return; }
    const rest = () => setSt((x) => (x.moving ? { ...x, moving: false } : x));
    // nothing to measure (an empty part): do not wait for a height that never comes
    if (!ready) { const t = setTimeout(rest, 150); return () => clearTimeout(t); }
    const run = Animated.timing(v, { toValue: to, duration: st.open ? MOTION.slow : MOTION.base, easing: EASE_OUT, useNativeDriver: false });
    run.start(({ finished }) => { if (finished) rest(); });
    return () => run.stop();
  }, [st, ready, v]);
  const gone = !st.open && !st.moving;
  const told = useRef(gone);
  useEffect(() => { if (gone && !told.current) closed.current?.(); told.current = gone; }, [gone]);
  if (gone) return null;
  const grow = (from: number, to: number) => v.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View pointerEvents={st.open ? 'auto' : 'none'} accessibilityElementsHidden={!st.open} importantForAccessibility={st.open ? 'auto' : 'no-hide-descendants'}
      style={st.moving ? { height: grow(0, h), marginTop: grow(-gap, 0), opacity: v, overflow: 'hidden' } : undefined}>
      <View onLayout={(e) => setH(e.nativeEvent.layout.height)} style={[style, st.moving && { position: 'absolute', top: 0, left: 0, right: 0 }]}>
        {typeof children === 'function' ? children() : children}
      </View>
    </Animated.View>
  );
}

/** The arrow of a part that opens: it turns over as the part does. */
export function FoldArrow({ open, color, size = 18 }: { open: boolean; color: string; size?: number }) {
  const turn = useFollow(open ? 1 : 0, { native: true });
  return <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}><ChevronDown size={size} color={color} /></Animated.View>;
}

/** Comes in just after the one above it: a short rise and fade, once. */
export function Arrive({ index = 0, from = 6, sideways = false, children, style, testID }: { index?: number; from?: number; sideways?: boolean; children: ReactNode; style?: ViewStyle; testID?: string }) {
  const v = useDrawIn({ delay: 40 + Math.min(index, 10) * 45, duration: MOTION.slow, native: true });
  const move = v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  return <Animated.View testID={testID} style={[style, { opacity: v, transform: [sideways ? { translateX: move } : { translateY: move }] }]}>{children}</Animated.View>;
}

export interface LeavingRow { key: string; node: ReactNode }
/** Where a row that has gone still shows while it closes: after the row it followed. */
export function withLeaving(before: readonly LeavingRow[], now: readonly LeavingRow[]): (LeavingRow & { gone: boolean })[] {
  const live = new Set(now.map((r) => r.key));
  const out = now.map((r) => ({ ...r, gone: false }));
  before.forEach((r, i) => {
    if (live.has(r.key)) return;
    const at = i === 0 ? 0 : out.findIndex((x) => x.key === before[i - 1]!.key) + 1;
    out.splice(at, 0, { ...r, gone: true });
  });
  return out;
}
/**
 * A list you work through: a row that is dealt with closes up instead of vanishing under the finger. Groups of rows can be
 * its rows too (`gap`: the parent's), so a group closes with its last row in it; `empty` shows once nothing is left.
 * Phase 55: a row that joins the list while it is on screen opens in its place, and `empty` opens once the last one is shut.
 */
export function LeavingRows({ rows, gap, empty }: { rows: readonly LeavingRow[]; gap?: number; empty?: ReactNode }) {
  const shown = useRef<readonly LeavingRow[]>(rows);
  const known = shown.current;
  const [, again] = useReducer((n: number) => n + 1, 0);
  const all = stillNow() ? rows.map((r) => ({ ...r, gone: false })) : withLeaving(shown.current, rows);
  useLayoutEffect(() => { shown.current = all; });
  return <>{all.map((r) => <Unfold key={r.key} open={!r.gone} arrives={!known.some((x) => x.key === r.key)} gap={gap} onClosed={() => { shown.current = shown.current.filter((x) => x.key !== r.key); again(); }}>{r.node}</Unfold>)}{empty && <Unfold open={all.length === 0} gap={gap}>{empty}</Unfold>}</>;
}
