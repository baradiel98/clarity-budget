/** What covers the page while it is open. */
const COVER = '[role="dialog"], .overlay, .sheet-view, .sheet-back';
/** What is still seen going down after it closed (ui/Sheet.tsx `leave`): the page under it can't be used yet. */
const LEAVING = '.sheet-view[aria-hidden="true"]';
/** One place, for a finger: the size of a button. */
const NEAR_PX = 44;
/** Once the page has settled, a press in the very same place is still the end of the same double tap for this long. */
export const SAME_PRESS_MS = 600;
/** Two pictures of the page this close together: the browser has caught up with its work. */
const CALM_MS = 100;
/** Pictures it waits for that at most, so a phone that is always slow is not blocked for ever. */
const MOST_FRAMES = 12;

export interface Settled { /** When the page could first be seen and used; Infinity until then. On the clock of `Event.timeStamp`. */ at: number }

/** Follows the page after it changed: it has settled when nothing is leaving any more and it has been drawn twice without the browser falling behind. */
export function settle(win: Window = window): Settled {
  const s: Settled = { at: Infinity };
  let frames = 0, before = 0;
  const next = (now: number) => {
    if (win.document.querySelector(LEAVING)) { before = 0; frames = 0; }
    else {
      frames++;
      if ((before && now - before <= CALM_MS) || frames >= MOST_FRAMES) { s.at = new Event('settled').timeStamp; return; } // the very clock presses are timed by
      before = now;
    }
    win.requestAnimationFrame(next);
  };
  win.requestAnimationFrame(next);
  return s;
}

/** When the person last pressed or typed: the moment itself, however much later a slow phone gets to it. */
let pressedAt = 0;
/** Whether the last press was made before what has settled could be read, or was the end of the double tap that brought it. */
export const beforeSeen = (shown: Settled): boolean => pressedAt < shown.at + SAME_PRESS_MS;

interface Closed { x: number; y: number; page: Settled; /** The last press here that was stopped: a third tap belongs to the same ones. */ last: number }

/**
 * A double tap on Save closed the form with its first tap; the second then landed on what had been under the button and
 * opened it. A press belongs to what was on the screen when it was made. So when a press closes something:
 *  1. nothing under it can be pressed until the page has settled, however long that takes (`settle`);
 *  2. a click counts only if a press was let through since: one that began on what has closed never ends on the page under it;
 *  3. in the same place, the page can be pressed a moment after it settled: by then the finger is no longer double tapping.
 * Typing in what opened ends all three. Scrolling is never stopped. The keyboard and assistive technology click without a press, so they aren't either.
 */
export function installClickThrough(win: Window = window): void {
  let pressed: { cover: Element; x: number; y: number } | null = null;
  /** Set from the moment a pressed cover is gone until the first press that is let through. */
  let closed: Closed | null = null;
  const watch = new MutationObserver(() => {
    if (!pressed || pressed.cover.isConnected) return;
    closed = { x: pressed.x, y: pressed.y, page: settle(win), last: 0 };
    pressed = null;
    watch.disconnect();
  });
  const tooSoon = (e: PointerEvent, c: Closed): boolean => e.timeStamp < c.page.at
    || (Math.hypot(e.clientX - c.x, e.clientY - c.y) < NEAR_PX && e.timeStamp < Math.max(c.page.at, c.last) + SAME_PRESS_MS);
  win.addEventListener('pointerdown', (e) => {
    pressedAt = e.timeStamp;
    if (closed && tooSoon(e, closed)) { closed.last = e.timeStamp; e.stopImmediatePropagation(); return; }
    closed = null;
    const cover = e.target instanceof Element ? e.target.closest(COVER) : null;
    watch.disconnect();
    pressed = cover && { cover, x: e.clientX, y: e.clientY };
    if (cover) watch.observe(win.document.body, { childList: true, subtree: true });
  }, true);
  // something typed or entered since: what closes now was not closed by the press, and the next press is not the end of a double tap
  for (const type of ['keydown', 'input']) win.addEventListener(type, (e) => { if (type === 'keydown') pressedAt = e.timeStamp; pressed = null; closed = null; watch.disconnect(); }, true);
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'touchstart']) {
    const touch = type === 'touchstart';
    win.addEventListener(type, (e) => {
      if (type === 'click' && (e as MouseEvent).detail === 0) { pressedAt = e.timeStamp; return; } // the keyboard, or assistive technology
      if (!closed || e.timeStamp >= Math.max(closed.page.at, closed.last) + SAME_PRESS_MS) return;
      e.stopImmediatePropagation();
      if (!touch) e.preventDefault(); // a touch may still scroll
    }, { capture: true, passive: touch });
  }
}
