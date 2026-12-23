import { Play, Square } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { FILM_BACK_MS, FILM_BEATS, FILM_EASE, FILM_FILL, FILM_MS, FILM_PLACE, FILM_SHOTS, FILM_UI, HOME_UI, ringNumbers, type FilmCard, type FilmMode, type StarterFilm as Film } from '@clarity/data';
import { formatShortDate, monthNameLong, tr } from '@clarity/shared';
import { Money } from '../ui/Money';
import { AnimatedCircle } from '../ui/motion';
import { T } from '../ui/Text';
import { mixHex, useTheme } from '../ui/theme';
import { VIZ } from '../ui/viz';

const R = 78, C = 2 * Math.PI * R, RING = 176, GAP = 44, WIDE = 0.46;
/** How far the picture runs past the page's text, so cards pass to the screen's own edge. */
const BLEED = 20;
const WAVE = 'M0 12V6Q25 0 50 6T100 6T150 6T200 6V12Z';
const SOFT = Easing.bezier(...FILM_EASE), OUT = Easing.bezier(0.23, 1, 0.32, 1);
const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

type Spot = { x: number; y: number; s: number };
/** The camera's whole way as points in time, because the phone's animation thread only knows straight lines between them. */
export function cameraPath(w: number, h: number): { at: number[]; spots: Spot[] } {
  const spot = (to: FilmCard | 'board'): Spot => (to === 'board'
    ? { x: (w - (2 * w + GAP) * WIDE) / 2, y: (h - (2 * h + GAP) * WIDE) / 2, s: WIDE }
    : { x: 0 - (w + GAP) * FILM_PLACE[to].col, y: 0 - (h + GAP) * FILM_PLACE[to].row, s: 1 });
  const at = [0], spots = [spot('safe')], STEPS = 20;
  FILM_SHOTS.slice(1).forEach((shot, i) => {
    const a = spot(FILM_SHOTS[i]!.to), b = spot(shot.to);
    for (let k = shot.at > at.at(-1)! ? 0 : 1; k <= STEPS; k++) {
      const p = SOFT(k / STEPS);
      at.push(shot.at + (shot.ms * k) / STEPS);
      spots.push({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, s: a.s + (b.s - a.s) * p });
    }
  });
  return { at, spots };
}
/** Where the camera is at `ms`. */
export function cameraAt({ at, spots }: ReturnType<typeof cameraPath>, ms: number): Spot {
  const i = at.findIndex((t) => t >= ms);
  if (i <= 0) return spots[i < 0 ? spots.length - 1 : 0]!;
  const a = spots[i - 1]!, b = spots[i]!, p = (ms - at[i - 1]!) / (at[i]! - at[i - 1]!);
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, s: a.s + (b.s - a.s) * p };
}

/**
 * Phase 34 (the web's features/StarterFilm.tsx): the starter page's tour, with the same cards and times
 * (packages/data starterFilm.ts). One clock runs on the phone's animation thread; the camera and every piece read it.
 * `children` is the live Safe to Spend, the board's first card. Stop takes the camera straight back from wherever it is.
 */
export function StarterFilm({ film, currency, mode, onMode, children }: { film: Film; currency: string; mode: FilmMode; onMode: (m: FilmMode) => void; children: ReactNode }) {
  const { c, scheme, well, liquid, liquidOver } = useTheme();
  const [box, setBox] = useState({ w: 340, h: 340 });
  const path = useMemo(() => cameraPath(box.w, box.h), [box]);
  const clock = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current; // the ring's drawing cannot run on the animation thread
  const back = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState<Spot>({ x: 0, y: 0, s: 1 });
  const set = useRef(onMode);
  set.current = onMode;
  const moving = mode === 'playing' || mode === 'back';
  useEffect(() => {
    if (!moving) return;
    if (mode === 'back') {
      back.setValue(0);
      const home = Animated.timing(back, { toValue: 1, duration: FILM_BACK_MS, easing: OUT, useNativeDriver: true });
      home.start(({ finished }) => { if (finished) set.current('still'); });
      return () => home.stop();
    }
    clock.setValue(0);
    sweep.setValue(0);
    const run = Animated.timing(clock, { toValue: FILM_MS, duration: FILM_MS, easing: Easing.linear, useNativeDriver: true });
    const draw = Animated.timing(sweep, { toValue: 1, delay: FILM_FILL.ring + FILM_BEATS[1], duration: 900, easing: SOFT, useNativeDriver: false });
    run.start(({ finished }) => { if (finished) set.current('done'); });
    draw.start();
    return () => { run.stop(); draw.stop(); };
  }, [mode, moving, clock, sweep, back]);
  const stop = () => clock.stopAnimation((ms) => { setLeft(cameraAt(path, ms)); onMode('back'); });

  const along = (k: keyof Spot) => (mode === 'back'
    ? back.interpolate({ inputRange: [0, 1], outputRange: [left[k], k === 's' ? 1 : 0] })
    : clock.interpolate({ inputRange: path.at, outputRange: path.spots.map((s) => s[k]) }));
  const beat = (n: number) => FILM_BEATS[Math.min(n, FILM_BEATS.length - 1)]!;
  /** From 0 to 1 over `ms`, starting at `at`, quick at first. */
  const turn = (at: number, ms: number, a: number, b: number) => {
    const ks = [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1];
    return clock.interpolate({ inputRange: ks.map((k) => at + ms * k), outputRange: ks.map((k) => a + (b - a) * OUT(k)), extrapolate: 'clamp' });
  };
  const piece = (at: number) => ({ opacity: turn(at, 500, 0, 1), transform: [{ translateY: turn(at, 500, 12, 0) }] });
  const edge = { borderRadius: 28, borderWidth: 1, backgroundColor: well, borderColor: scheme === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.7)' } as const;
  const rest = mode === 'back' ? back.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }) : turn(0, 300, 0, 1);
  const month = monthNameLong(Number(film.month.slice(5, 7)));
  const ids = film.share.slices.map((s) => s.id), numbers = ringNumbers(ids, ids), v = VIZ[scheme];
  const color = (id: string | null) => v.ring[numbers.get(id)! - 1]!;
  const small = { fontSize: 13, lineHeight: 18 } as const, strong = { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21 } as const;
  const card = (id: Exclude<FilmCard, 'safe'>, title: string, body: ReactNode) => (
    <View testID={`film-${id}`} style={{ position: 'absolute', left: (box.w + GAP) * FILM_PLACE[id].col, top: (box.h + GAP) * FILM_PLACE[id].row, width: box.w, height: box.h, justifyContent: 'center', gap: 12 }}>
      <View style={[edge, { position: 'absolute', left: -10, right: -10, top: 0, bottom: 0 }]} />
      <Animated.View style={{ position: 'absolute', inset: 0, padding: 20, justifyContent: 'center', gap: 16, opacity: turn(FILM_FILL[id], 600, 1, 0) }}>
        {([['38%', 20], ['62%', 40], ['100%', 84], ['80%', 20], ['54%', 20]] as const).map(([width, height]) => <View key={width} style={{ width, height, borderRadius: Math.min(20, height / 2), backgroundColor: c.text, opacity: 0.09 }} />)}
      </Animated.View>
      <Animated.View style={piece(FILM_FILL[id])}><T maxFontSizeMultiplier={1.1} style={{ fontSize: 20, lineHeight: 26, letterSpacing: -0.4, fontFamily: 'Inter_700Bold' }}>{title}</T></Animated.View>
      {body}
    </View>
  );
  let round = 0;
  return (
    <View testID="starter-film">
      <Pressable accessible={false} disabled={mode !== 'playing'} onPress={stop} testID="film-stage" style={moving ? { overflow: 'hidden', marginHorizontal: -BLEED, paddingHorizontal: BLEED } : undefined}>
        <Animated.View testID="film-board" style={moving ? { transformOrigin: 'top left', transform: [{ translateX: along('x') }, { translateY: along('y') }, { scale: along('s') }] } : undefined}>
          {moving && <Animated.View {...HIDDEN} style={[edge, { position: 'absolute', left: -10, right: -10, top: 0, bottom: 0, opacity: mode === 'back' ? rest : clock.interpolate({ inputRange: [0, 500, 9900, FILM_MS], outputRange: [0, 1, 1, 0] }) }]} />}
          <View {...(moving ? HIDDEN : {})} pointerEvents={moving ? 'none' : 'auto'} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (!moving && (Math.abs(w - box.w) > 0.5 || Math.abs(h - box.h) > 0.5)) setBox({ w, h }); }}>{children}</View>
          {moving && (
            <Animated.View {...HIDDEN} pointerEvents="none" testID="film-rest" style={{ position: 'absolute', left: 0, top: 0, opacity: rest }}>
              {card('next', HOME_UI.nextUp, film.next.map((r, i) => (
                <Animated.View key={r.id} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 14, borderRadius: 20, backgroundColor: well }, piece(FILM_FILL.next + beat(i + 1))]}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.textSecondary, opacity: 0.5 }} />
                  <View style={{ flex: 1 }}><T numberOfLines={1} maxFontSizeMultiplier={1.1} style={strong}>{r.name}</T><T maxFontSizeMultiplier={1.1} color="textSecondary" style={small}>{formatShortDate(r.date)}</T></View>
                  <T maxFontSizeMultiplier={1.1} num color={r.cents > 0 ? 'positive' : 'text'} style={strong}>{r.estimated ? '≈ ' : ''}<Money cents={r.cents} currency={currency} sign="always" color={r.cents > 0 ? 'positive' : 'text'} maxFontSizeMultiplier={1.1} style={strong} /></T>
                </Animated.View>
              )))}
              {card('ring', FILM_UI.where, <>
                <View style={{ alignSelf: 'center', width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={RING} height={RING} viewBox="0 0 200 200" style={{ position: 'absolute' }}>
                    {film.parts.map((p) => {
                      const len = (p.cents / film.share.purchasesCents) * C, dash = Math.max(0.8, len - 3), from = round;
                      round += len;
                      // one line drawn round: each part starts when the one before it is full
                      return <AnimatedCircle key={p.key} cx={100} cy={100} r={R} fill="none" stroke={p.rest ? v.rest : color(p.id)} strokeWidth={24} strokeDasharray={`${dash} ${C}`} strokeDashoffset={sweep.interpolate({ inputRange: [from / C, Math.min(1, (from + len) / C)], outputRange: [dash, 0], extrapolate: 'clamp' })} transform={`rotate(${(from / C) * 360 - 90} 100 100)`} />;
                    })}
                  </Svg>
                  <Animated.View style={[{ alignItems: 'center' }, piece(FILM_FILL.ring + beat(3))]}>
                    <Money cents={film.share.spendingCents} currency={currency} maxFontSizeMultiplier={1.1} style={{ fontSize: 20, lineHeight: 26, fontFamily: 'Inter_700Bold' }} />
                    <T maxFontSizeMultiplier={1.1} color="textSecondary" style={small}>{tr(`spent in ${month}`, `gastado en ${month}`)}</T>
                  </Animated.View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 14, rowGap: 4 }}>
                  {film.share.slices.slice(0, 3).map((s, i) => (
                    <Animated.View key={s.id ?? 'none'} style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, piece(FILM_FILL.ring + 300 + beat(i + 1))]}>
                      <View style={{ width: 10, height: 10, borderRadius: 4, backgroundColor: color(s.id) }} />
                      <T maxFontSizeMultiplier={1.1} style={{ fontSize: 14, lineHeight: 20 }}>{s.name}</T><T num maxFontSizeMultiplier={1.1} style={{ fontSize: 14, lineHeight: 20, fontFamily: 'Inter_600SemiBold' }}>{s.pct}%</T>
                    </Animated.View>
                  ))}
                </View>
              </>)}
              {card('budgets', FILM_UI.budgets, (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {film.tiles.map((t, i) => {
                    const lq = t.over ? liquidOver : liquid[i % liquid.length]!, fill = scheme === 'dark' ? lq : mixHex(lq, '#FFFFFF', 0.8), high = (116 * t.pct) / 100;
                    return (
                      <Animated.View key={t.id} style={[{ width: (box.w - 10) / 2 - 0.5, height: 116, overflow: 'hidden', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, backgroundColor: well }, piece(FILM_FILL.budgets + beat(i + 1))]}>
                        <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: high, backgroundColor: fill, transform: [{ translateY: turn(FILM_FILL.budgets + beat(i + 1) + 200, 900, high + 12, 0) }] }}>
                          {t.pct > 0 && t.pct < 100 && <Svg style={{ position: 'absolute', left: 0, top: -10 }} width={box.w} height={11} viewBox="0 0 200 12" preserveAspectRatio="none"><Path d={WAVE} fill={fill} /></Svg>}
                        </Animated.View>
                        <T numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 15, lineHeight: 20, fontFamily: 'Inter_600SemiBold' }}>{t.name}</T>
                        <T maxFontSizeMultiplier={1.1} style={small}><Money cents={Math.abs(t.leftCents)} currency={currency} maxFontSizeMultiplier={1.1} style={{ fontSize: 19, lineHeight: 24, fontFamily: 'Inter_700Bold' }} /> {t.over ? tr('over', 'de más') : tr('left', 'restantes')}</T>
                      </Animated.View>
                    );
                  })}
                </View>
              ))}
            </Animated.View>
          )}
        </Animated.View>
      </Pressable>
      {/* one control in one place, under the picture: it never covers a card */}
      <Pressable testID="film-btn" accessibilityRole="button" hitSlop={{ top: 4, bottom: 4 }} onPress={() => (mode === 'playing' ? stop() : mode === 'back' ? undefined : onMode('playing'))}
        style={({ pressed }) => [edge, { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minWidth: 190, minHeight: 36, marginTop: 4, paddingHorizontal: 16, borderRadius: 18, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
        {mode === 'playing' ? <Square size={13} color={c.accent} fill={c.accent} /> : <Play size={14} color={c.accent} fill={c.accent} />}
        <T maxFontSizeMultiplier={1.3} style={{ color: c.accent, fontSize: 15, lineHeight: 20, fontFamily: 'Inter_600SemiBold' }}>{mode === 'playing' ? FILM_UI.stop : FILM_UI.play}</T>
      </Pressable>
    </View>
  );
}
