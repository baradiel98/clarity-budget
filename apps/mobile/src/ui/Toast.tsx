import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf } from '@clarity/data';
import { useSession } from '../state/session';
import { Glass } from './Glass';
import { EASE_OUT, MOTION, stillNow } from './motion';
import { T } from './Text';
import { FONT } from './theme';

interface ToastItem {
  message: string;
  action?: { label: string; run: () => void };
}
/** Phase 63: the second half of a double tap can't press a button that has only just arrived under the finger. */
const SAME_PRESS_MS = 600;
const Ctx = createContext<(t: ToastItem) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  // Phase 19h: the toast is glass like the bars, so it follows the Bar style. The provider sits above
  // the lock screen, so the style is read only while a workspace is open (toasts only appear then).
  const { phase } = useSession();
  // Phase 51 (the website's Phase 48): a message can name a purchase, and its Undo belongs to the data it was made in. It goes
  // with that data: at a lock, and on entering or leaving the sample data. One that arrives with new data stays ("Backup restored").
  const store = phase?.kind === 'ready' ? phase.store : null;
  const was = useRef<{ store: typeof store; item: ToastItem | null }>({ store, item: null });
  useLayoutEffect(() => {
    const w = was.current;
    if (w.store && w.store !== store && item && item === w.item) { if (timer.current) clearTimeout(timer.current); setItem(null); }
    was.current = { store, item };
  }, [store, item]);
  const settings = phase?.kind === 'ready' ? phase.store?.data?.settings : undefined; // tolerant: some test doubles of the session carry no phase
  const clear = !!settings && barStyleOf(settings) === 'clear';
  // Phase 31: it slides, never fades: glass that is part see-through loses its blur on iOS
  const drop = useRef(new Animated.Value(0)).current;
  const slide = useCallback((toValue: number, then?: () => void) => {
    if (stillNow()) { drop.setValue(toValue); then?.(); return; }
    Animated.timing(drop, { toValue, duration: toValue ? MOTION.base : MOTION.slow, easing: EASE_OUT, useNativeDriver: true }).start(({ finished }) => { if (finished) then?.(); });
  }, [drop]);
  const hide = useCallback(() => slide(1, () => setItem(null)), [slide]);
  const early = useRef(false); // VoiceOver and TalkBack press without a finger going down, so they are never early
  const usable = useRef(Infinity); // when its button may be pressed: a moment after it has come to rest
  const showing = item !== null;
  useEffect(() => { usable.current = Date.now() + SAME_PRESS_MS; }, [item]); // one message in another's place: its button means something else now
  useEffect(() => {
    if (!showing) return;
    usable.current = Infinity;
    drop.setValue(stillNow() ? 0 : 1);
    slide(0, () => { usable.current = Date.now() + SAME_PRESS_MS; });
  }, [showing, drop, slide]);
  const show = useCallback((t: ToastItem) => {
    if (timer.current) clearTimeout(timer.current);
    setItem(t);
    // Android reads a live region by itself; an iPhone has to be told, after what it is saying now
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(t.message, { queue: true });
    timer.current = setTimeout(hide, t.action ? 6000 : 3500);
  }, [hide]);
  return (
    <Ctx.Provider value={show}>
      {children}
      {item && (
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 84, transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, insets.bottom + 200] }) }] }} accessibilityLiveRegion="polite">
          <Glass clear={clear} testID={clear ? 'toast-clear' : 'toast-glass'} style={{ borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, gap: 12 }}>
            <T style={{ flex: 1 }} variant="callout" maxFontSizeMultiplier={1.4} numberOfLines={item.action ? 3 : undefined}>{item.message}</T>
            {item.action && (
              <Pressable accessibilityRole="button" hitSlop={12} onPressIn={() => { early.current = Date.now() < usable.current; }} onPress={() => { const no = early.current; early.current = false; if (no) return; item.action!.run(); hide(); }}>
                <T variant="callout" maxFontSizeMultiplier={1.4} color="accent" style={{ fontFamily: FONT.semibold }}>{item.action.label}</T>
              </Pressable>
            )}
          </Glass>
        </Animated.View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
