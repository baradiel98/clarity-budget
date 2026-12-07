import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf } from '@clarity/data';
import { useSession } from '../state/session';
import { Glass } from './Glass';
import { T } from './Text';
import { FONT } from './theme';

interface ToastItem {
  message: string;
  action?: { label: string; run: () => void };
}
const Ctx = createContext<(t: ToastItem) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  // Phase 19h: the toast is glass like the bars, so it follows the Bar style (Clear by default). The provider sits above
  // the lock screen, so the style is read only while a workspace is open (toasts only appear then).
  const { phase } = useSession();
  const settings = phase?.kind === 'ready' ? phase.store?.data?.settings : undefined; // tolerant: some test doubles of the session carry no phase
  const clear = !!settings && barStyleOf(settings) === 'clear';
  const show = useCallback((t: ToastItem) => {
    if (timer.current) clearTimeout(timer.current);
    setItem(t);
    timer.current = setTimeout(() => setItem(null), t.action ? 6000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {item && (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 150 }} accessibilityLiveRegion="polite">
          <Glass clear={clear} testID={clear ? 'toast-clear' : 'toast-glass'} style={{ borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, gap: 12 }}>
            <T style={{ flex: 1 }} variant="callout">{item.message}</T>
            {item.action && (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { item.action!.run(); setItem(null); }}>
                <T variant="callout" color="accent" style={{ fontFamily: FONT.semibold }}>{item.action.label}</T>
              </Pressable>
            )}
          </Glass>
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
