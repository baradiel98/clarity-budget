import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { HOME_UI, SKY_UI, skyRiseAt, skyRiseDay, type FilmMode, type HomeTimeline, type SkyDay } from '@clarity/data';
import { formatCents, formatShortDate, formatWeekdayDate, type CurrencyCode, type ISODate } from '@clarity/shared';
import { reduceMotion, useFollow } from './motion';
import { RollDigits } from './RollDigits';
import { T } from './Text';
import { mixHex, useTheme } from './theme';

const EDGE = 22, TOP = 150, RISE = 118, SUN = 68;
/** Height of the arc at `pct` (0 = today, 100 = the last day), as on the web. */
const y = (pct: number) => TOP - Math.sin((Math.PI * pct) / 100) * RISE;
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** The sun's height all along its path, for `interpolate`: it follows the curve instead of cutting across the sky. */
const STOPS = Array.from({ length: 61 }, (_, k) => (k / 60) * 100);
const HEIGHTS = STOPS.map(y);
const GLIDE = Easing.bezier(0.3, 0.6, 0.4, 1); // as on the web (daybreak.css)

/** The day under a swipe that started on `from` and moved `dx`, one step being the width of a day. */
export const dayAt = (from: number, dx: number, step: number, last: number) => Math.max(0, Math.min(last, Math.round(from + dx / step)));

/**
 * Phase 27 (the web's ui/SunArc.tsx): Safe to Spend's period as the sun's path. A swipe anywhere on the sky moves the sun a
 * day at a time; a tap goes to that day; up and down still scrolls the page. For screen readers it is one adjustable
 * control. Paydays are the large green dots, bills and transfers the small ones, the ring is the lowest point. Marks come
 * from `buildHomeTimeline`, balances from `buildSkyDays`.
 */
export function SunArc({ line, days, end, currency, showLow, tour, low: short }: { line: HomeTimeline; days: SkyDay[]; end: ISODate; currency: CurrencyCode; showLow: boolean; /** The starter page's tour: it starts from today, and when it has played the sun rises. Any touch takes over. */ tour?: FilmMode; /** The starter page on a short phone: no room is kept for a second line of the note. */ low?: boolean }) {
  const { c, p, scheme } = useTheme();
  const [w, setW] = useState(320);
  const [picked, setPicked] = useState(0);
  const last = Math.max(0, days.length - 1);
  const starter = tour !== undefined;
  const i = Math.min(picked, last);
  const day = days[i];
  const pct = last ? (i / last) * 100 : 0;
  const x = (at: number) => EDGE + (at / 100) * (w - 2 * EDGE);

  // what the finger needs, kept current for the one PanResponder
  const now = useRef({ i, last, step: 1 });
  now.current = { i, last, step: (w - 2 * EDGE) / Math.max(1, last) };
  const from = useRef({ i: 0, dx: 0 });
  const pressed = useRef<{ x: number; i: number } | null>(null);
  const [touched, setTouched] = useState(false);
  const go = (n: number) => { setTouched(true); if (n !== now.current.i) { void Haptics.selectionAsync(); setPicked(n); } };
  const goRef = useRef(go);
  goRef.current = go;
  const pan = useMemo(() => {
    const sideways = (g: { dx: number; dy: number }) => {
      const yes = now.current.last > 0 && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy);
      if (yes) from.current = { i: now.current.i, dx: g.dx };
      return yes;
    };
    // React Native counts `dx` anew once the swipe is ours. A fast finger is far along by then: what it had moved counts too
    const follow = (dx: number) => goRef.current(dayAt(from.current.i, from.current.dx + dx, now.current.step, now.current.last));
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => sideways(g),
      onMoveShouldSetPanResponderCapture: (_e, g) => sideways(g),
      onPanResponderGrant: () => follow(0),
      onPanResponderMove: (_e, g) => follow(g.dx),
      onPanResponderRelease: (_e, g) => follow(g.dx),
      onPanResponderTerminationRequest: () => false, // once the sun is held, the page does not take the finger back
    });
  }, []);

  // one value, its place along the path: however far a quick swipe sends it, it glides there on the curve
  const along = useFollow(pct, { native: true, duration: 380, easing: GLIDE });
  const left = along.interpolate({ inputRange: [0, 100], outputRange: [EDGE, w - EDGE] });
  const top = along.interpolate({ inputRange: STOPS, outputRange: HEIGHTS });
  useEffect(() => { if (tour === 'playing') { setPicked(0); setTouched(false); } }, [tour]);
  // the rise, as on the web: a touch ends it where it is; with Reduce Motion there is none
  useEffect(() => {
    if (tour !== 'done' || touched || !last) return;
    let live = true, id = 0;
    void reduceMotion().then((still) => {
      if (!live || still) return;
      const to = skyRiseDay(line, last);
      let t0: number | null = null;
      const step = (t: number) => { if (!live) return; const n = skyRiseAt(t - (t0 ??= t), to); setPicked(n); if (n < to) id = requestAnimationFrame(step); };
      id = requestAnimationFrame(step);
    });
    return () => { live = false; cancelAnimationFrame(id); };
  }, [tour, touched, last, line]);
  const spin = useRef(new Animated.Value(0)).current;
  const nudge = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    const runs: Animated.CompositeAnimation[] = [];
    void reduceMotion().then((still) => {
      if (!live || still) return;
      const step = (toValue: number, duration: number) => Animated.timing(nudge, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      runs.push(Animated.loop(Animated.timing(spin, { toValue: 1, duration: 26_000, easing: Easing.linear, useNativeDriver: true })));
      if (!starter) runs.push(Animated.sequence([Animated.delay(1200), step(24, 450), step(-3, 450), step(0, 300)])); // "you can move me", once
      runs.forEach((r) => r.start());
    });
    return () => { live = false; runs.forEach((r) => r.stop()); };
  }, [spin, nudge, starter]);

  const low = `${HOME_UI.lowest(line.low.date)} ${formatCents(line.low.cents, currency)}`;
  const drop = w < 300 || low.length > 26; // no room between "Today" and the last day: its own line
  const labelAt = () => {
    const tw = Math.ceil(low.length * 7.6), [lead, trail] = drop ? [0, 0] : [48, 62];
    return { position: 'absolute' as const, width: tw, textAlign: 'center' as const, left: Math.max(lead, Math.min(x(line.low.pct) - tw / 2, w - trail - tw)) };
  };
  const path = useMemo(() => `M${Array.from({ length: 61 }, (_, k) => { const at = (k / 60) * 100; return `${(EDGE + (at / 100) * (w - 2 * EDGE)).toFixed(1)} ${y(at).toFixed(1)}`; }).join('L')}`, [w]);
  const dot = (at: number, size: number) => ({ position: 'absolute' as const, left: x(at) - size / 2, top: y(at) - size / 2, width: size, height: size, borderRadius: size / 2 });
  const isHit = (date: ISODate) => i > 0 && day?.date === date;
  const balance = day ? formatCents(day.cents, currency) : '';
  const title = i === 0 ? SKY_UI.now : day ? formatWeekdayDate(day.date) : '';
  const small = { fontSize: 13, lineHeight: 18, color: c.textSecondary } as const;
  const dark = scheme === 'dark';
  const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
  return (
    <>
      <View testID="timeline" {...pan.panHandlers} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: drop ? 216 : 198, marginTop: 6 }}>
        <View accessible accessibilityRole="image" accessibilityLabel={line.summary} testID="timeline-pic" pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 6, height: 156 }}>
          <Svg width={w} height={160} style={{ position: 'absolute' }}><Path d={path} fill="none" stroke={c.text} strokeOpacity={0.45} strokeWidth={2.5} strokeDasharray="2 7" strokeLinecap="round" /></Svg>
          <View style={{ position: 'absolute', left: 4, right: 4, top: 151, height: 1, backgroundColor: c.text, opacity: 0.3 }} />
          {line.bills.map((m) => <View key={m.id} testID="timeline-out" style={[dot(m.pct, 8), { backgroundColor: c.text, transform: [{ scale: isHit(m.date) ? 1.6 : 1 }] }]} />)}
          {line.paydays.map((m) => <View key={m.id} testID="timeline-in" style={[dot(m.pct, 13), { backgroundColor: c.positive, transform: [{ scale: isHit(m.date) ? 1.6 : 1 }] }]} />)}
          <View testID="timeline-low" style={[dot(line.low.pct, 18), { borderWidth: 2.5, borderColor: line.low.cents < 0 ? c.negative : c.text }]} />
          <Animated.View testID="sun" style={{ position: 'absolute', left: -SUN / 2, top: -SUN / 2, width: SUN, height: SUN, transform: [{ translateX: Animated.add(left, nudge) }, { translateY: top }] }}>
            {!dark && (
              <Animated.View style={{ position: 'absolute', inset: 0, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
                <Svg width={SUN} height={SUN} viewBox="-34 -34 68 68">{RAYS.map((q) => <Path key={q} d="M0 -25V-30" transform={`rotate(${q})`} stroke={p.sun} strokeWidth={3} strokeLinecap="round" />)}</Svg>
              </Animated.View>
            )}
            <Svg width={SUN} height={SUN} viewBox="-34 -34 68 68">
              <Circle r={31} fill={p.sun} fillOpacity={dark ? 0.16 : 0.36} />
              <Circle r={19} fill={dark ? '#F3EEDD' : p.sun} stroke="#FFFFFF" strokeWidth={3} />
              {dark && <G fill="#D9D2BB"><Circle cx={-6} cy={-5} r={4} /><Circle cx={7} cy={3} r={5} /><Circle cx={-4} cy={9} r={2.6} /></G>}
            </Svg>
          </Animated.View>
        </View>
        {day && (
          <View {...hidden} pointerEvents="none" testID="sky-balance" style={{ position: 'absolute', top: 82, alignSelf: 'center', minWidth: 132, alignItems: 'center', paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8, borderRadius: 18, borderWidth: 1, borderColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.6)', backgroundColor: mixHex(c.surface, c.bg, 0.6) }}>
            <T maxFontSizeMultiplier={1.1} style={small}>{title}</T>
            <RollDigits text={balance} color={day.cents < 0 ? 'negative' : 'text'} />
          </View>
        )}
        <T {...hidden} pointerEvents="none" maxFontSizeMultiplier={1.1} style={[small, { position: 'absolute', left: 0, top: 178 }]}>{HOME_UI.today}</T>
        {showLow && <T testID="sts-low" pointerEvents="none" num maxFontSizeMultiplier={1.1} numberOfLines={1} style={[small, labelAt(), { top: drop ? 196 : 178, color: c.text, fontFamily: 'Inter_700Bold' }]}>{low}</T>}
        <T {...hidden} pointerEvents="none" maxFontSizeMultiplier={1.1} style={[small, { position: 'absolute', right: 0, top: 178 }]}>{formatShortDate(end)}</T>
        {last > 0 && (
          <Pressable testID="sky-slider" accessibilityRole="adjustable" accessibilityLabel={SKY_UI.slider}
            accessibilityValue={{ text: day ? `${title}: ${balance}. ${i === 0 ? '' : SKY_UI.day(day, currency)}`.trim() : '' }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => goRef.current(Math.max(0, Math.min(last, i + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
            onPressIn={(e) => { setTouched(true); pressed.current = { x: e.nativeEvent.locationX, i }; }}
            onPress={(e) => {
              // a quick flick can end before it counts as a swipe: it still moves the sun from where it was, never to the finger
              const at = e.nativeEvent.locationX, p0 = pressed.current, dx = p0 ? at - p0.x : 0;
              pressed.current = null;
              goRef.current(p0 && Math.abs(dx) > 6 ? dayAt(p0.i, dx, now.current.step, last) : dayAt(0, at - EDGE, now.current.step, last));
            }}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 170 }} />
        )}
      </View>
      {day && <T variant="callout" color="textSecondary" testID="sky-day" style={{ minHeight: short ? 20 : 40, marginTop: starter ? 4 : 10, fontSize: 14, lineHeight: 20, ...(starter ? { textAlign: 'center' } : {}) }}>{i === 0 ? SKY_UI.hint : tour === 'done' && !touched ? `${SKY_UI.projected}\n${SKY_UI.hint}` : <><T variant="callout" style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20 }}>{SKY_UI.day(day, currency)}</T> {SKY_UI.projected}</>}</T>}
    </>
  );
}
