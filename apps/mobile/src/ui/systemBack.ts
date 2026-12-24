import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/** Android's Back, by button or gesture, where a screen has steps of its own: it does what the page's Back does instead of leaving the app. Nothing without `onBack`; while `busy` it waits. */
export function useSystemBack(onBack: (() => void) | undefined, busy = false) {
  const now = useRef({ onBack, busy });
  useEffect(() => { now.current = { onBack, busy }; });
  const on = !!onBack;
  useEffect(() => {
    if (!on) return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => { if (!now.current.busy) now.current.onBack?.(); return true; });
    return () => s.remove();
  }, [on]);
}
