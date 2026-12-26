/** What covers the page while it is open. */
const COVER = '[role="dialog"], .overlay, .sheet-view, .sheet-back';
/** A double-click's second press: as soon as this, and as near as this, to the first. */
export const SAME_PRESS_MS = 600;
const NEAR_PX = 24;
const REST = ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'] as const;

/**
 * A double-click on Save closes the form with its first click; the second then landed on the row that had been under the
 * button and opened it. Everything of a press is stopped here when the press before it, in the same place a moment ago, was
 * in something that has closed since. The keyboard and assistive technology click without a press, so they are never stopped.
 */
export function installClickThrough(win: Window = window): void {
  let last: { x: number; y: number; at: number; cover: Element } | null = null;
  let stopping = false;
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
  win.addEventListener('pointerdown', (e) => {
    stopping = !!last && !last.cover.isConnected && e.timeStamp - last.at < SAME_PRESS_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < NEAR_PX;
    if (stopping) { last = { ...last!, at: e.timeStamp }; stop(e); return; }
    const cover = e.target instanceof Element ? e.target.closest(COVER) : null;
    last = cover && { x: e.clientX, y: e.clientY, at: e.timeStamp, cover };
  }, true);
  // something typed or entered in between: two presses, not a double-click
  for (const type of ['keydown', 'input']) win.addEventListener(type, () => { last = null; }, true);
  for (const type of REST) win.addEventListener(type, (e) => { if (stopping && !(e.type === 'click' && (e as MouseEvent).detail === 0)) stop(e); }, { capture: true, passive: false });
}
