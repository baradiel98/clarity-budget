import { useEffect, type RefObject } from 'react';

const THROW = 0.45; // px per ms: a flick this fast closes it, however short

/**
 * Phase 47: a page that lies over the app follows the finger down when it is pulled from its top, and closes when let go
 * far enough or fast enough; otherwise it slides back (its own CSS transition does both). Reading further down scrolls.
 */
export function usePullDown(ref: RefObject<HTMLElement | null>, on: boolean, close: () => void) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const scroller = el.querySelector<HTMLElement>('[data-scroll]');
    let y0 = 0, x0 = 0, d = 0, id = -1;
    let mode: 'wait' | 'pull' | 'off' = 'off';
    let last: { y: number; t: number }[] = [];
    const finger = (e: TouchEvent) => [...e.changedTouches].find((t) => t.identifier === id);
    const start = (e: TouchEvent) => {
      if (e.touches.length > 1) return; // a second finger changes nothing
      const t = e.touches[0]!;
      const inScroller = !!scroller?.contains(e.target as Node);
      id = t.identifier; y0 = t.clientY; x0 = t.clientX; d = 0; last = [{ y: y0, t: e.timeStamp }];
      mode = inScroller && scroller!.scrollTop > 0 ? 'off' : 'wait';
    };
    const move = (e: TouchEvent) => {
      const t = finger(e);
      if (!t || mode === 'off') return;
      const dy = t.clientY - y0;
      if (mode === 'wait') {
        if (Math.abs(dy) < 3 && Math.abs(t.clientX - x0) < 3) return;
        if (dy <= Math.abs(t.clientX - x0)) { mode = 'off'; return; }
        mode = 'pull';
        y0 = t.clientY; // from here, so that it doesn't jump
        el.style.transition = 'none';
      }
      e.preventDefault();
      d = Math.max(0, t.clientY - y0);
      el.style.translate = `0 ${d}px`;
      last = [...last.filter((p) => e.timeStamp - p.t < 90), { y: t.clientY, t: e.timeStamp }];
    };
    const end = (e: TouchEvent) => {
      if (!finger(e)) return;
      const was = mode;
      mode = 'off'; id = -1;
      if (was !== 'pull') return;
      const a = last[0]!, b = last[last.length - 1]!;
      const speed = e.timeStamp - b.t < 90 && b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;
      const shut = e.type === 'touchend' && (speed > THROW || (speed > -0.1 && d > el.offsetHeight * 0.28));
      if (shut) close();
      // the class that closes it is on by the next frame: let the page go from where the finger left it
      requestAnimationFrame(() => { el.style.transition = ''; el.style.translate = ''; });
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [ref, on, close]);
}
