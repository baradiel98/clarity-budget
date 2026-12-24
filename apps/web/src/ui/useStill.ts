import { useEffect, type RefObject } from 'react';

/**
 * Phase 49 (owner): a menu that fits on the screen does not follow the finger. Safari ignores `overscroll-behavior` where
 * there is nothing to scroll, and pulls the page behind along. Only a drag on something longer than its room may scroll
 * (large text on a small phone); two fingers still zoom.
 */
export function useStill(ref: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const move = (e: TouchEvent) => {
      if (e.touches.length > 1 || !e.cancelable) return;
      for (let n = e.target as Element | null; n && el.contains(n); n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return;
      }
      e.preventDefault();
    };
    el.addEventListener('touchmove', move, { passive: false });
    return () => el.removeEventListener('touchmove', move);
  }, [ref, on]);
}
