/** What covers the page while it is open. */
const COVER = '[role="dialog"], .overlay, .sheet-view, .sheet-back';
/** What is still seen going down after it closed (ui/Sheet.tsx `leave`): the page under it can't be used yet. */
const LEAVING = '.sheet-view[aria-hidden="true"]';
/** What answers to a press. A message (ui/Toast.tsx) counts as a whole: it lies over what it covers. */
const CONTROL = 'button, a, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [data-sonner-toast]';
/** One place, for a finger: the size of a button. */
const NEAR_PX = 44;
/** Once the page has settled, a press in the very same place is still the end of the same double tap for this long. */
export const SAME_PRESS_MS = 600;
/** Two pictures of the page this close together: the browser has caught up with its work. */
const CALM_MS = 100;
/** Pictures it waits for that at most, so a phone that is always slow is not blocked for ever. */
const MOST_FRAMES = 12;

export interface Settled { /** When the page could first be seen and used; Infinity until then. On the clock of `Event.timeStamp`. */ at: number }

/**
 * Follows the page after it changed: it has settled when nothing is leaving any more and it has been drawn twice without the
 * browser falling behind. `still`: asked at each picture; false when something still moves, and the count starts again.
 */
export function settle(win: Window = window, still: () => boolean = () => true, then?: () => void): Settled {
  const s: Settled = { at: Infinity };
  let frames = 0, before = 0;
  const next = (now: number) => {
    if (!still() || win.document.querySelector(LEAVING)) { before = 0; frames = 0; }
    else {
      frames++;
      if ((before && now - before <= CALM_MS) || frames >= MOST_FRAMES) { s.at = new Event('settled').timeStamp; then?.(); return; } // the very clock presses are timed by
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

/** What a button says it does; empty for a switch, which stays the same thing whichever way it is turned. */
const says = (c: Element): string => (c.matches(AROUND) || c.matches('[aria-expanded], [aria-pressed], [aria-checked], [aria-selected], input, select, textarea, label') ? '' : c.getAttribute('aria-label') ?? c.textContent ?? '');
/** The dimmed page around a form: pressing it closes the form, so it is something to press too (Phase 64). */
const AROUND = '.sheet-view, .sheet-back, .overlay';
const controlOf = (el: EventTarget | null): Element | null => (el instanceof Element ? (el.matches(AROUND) ? el : el.closest(CONTROL)) : null);

/** The controls a finger at one place could reach, and where they lie. */
class Spot {
  private readonly first: Map<Element, DOMRect>;
  private readonly said: Map<Element, string>;
  private seen: Map<Element, DOMRect>;
  /** When what lies here last came to rest after changing; -Infinity while it is still as it was pressed, Infinity while it changes. */
  at = -Infinity;
  last = -Infinity;
  readonly pressedAt = new Event('pressed').timeStamp;
  private following = false;
  private words = '';
  private over = false;
  constructor(private readonly win: Window, readonly x: number, readonly y: number) {
    this.first = this.seen = this.look();
    this.said = new Map([...this.first.keys()].map((c) => [c, says(c)]));
    this.words = [...this.said.values()].join('|');
    this.watch.observe(win.document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'aria-hidden', 'aria-expanded', 'aria-busy'] });
    this.follow();
  }
  private look(): Map<Element, DOMRect> {
    const found = new Map<Element, DOMRect>(), a = NEAR_PX / 2, b = NEAR_PX - 2;
    for (const dx of [0, -a, a, -b, b]) for (const dy of [0, -a, a, -b, b]) {
      const c = controlOf(this.win.document.elementFromPoint(this.x + dx, this.y + dy));
      if (c && !found.has(c)) found.set(c, c.getBoundingClientRect());
    }
    return found;
  }
  /** A slow save can change this place long after the press, so whatever comes or goes is looked at. */
  private readonly watch = new MutationObserver(() => this.follow());
  private same(now: Map<Element, DOMRect>): boolean {
    return now.size === this.seen.size && [...now].every(([el, r]) => { const b = this.seen.get(el); return !!b && Math.abs(b.top - r.top) < 1 && Math.abs(b.left - r.left) < 1; });
  }
  follow(): void {
    if (this.following || this.over) return;
    this.following = true;
    settle(this.win, () => {
      const now = this.look(), words = [...now.keys()].map(says).join('|');
      const same = this.same(now) && words === this.words;
      this.seen = now; this.words = words;
      if (!same) this.at = Infinity;
      return same;
    }, () => { this.following = false; if (this.at === Infinity) this.at = new Event('settled').timeStamp; });
  }
  /** Whether what is pressed now lay in the same place and said the same when this spot was pressed: a neighbour, or the same button again. */
  had(control: Element): boolean {
    const was = this.first.get(control), is = control.getBoundingClientRect();
    return !!was && Math.abs(was.top - is.top) < 8 && Math.abs(was.left - is.left) < 8 && this.said.get(control) === says(control);
  }
  /** Whether it is still changing, or came to rest so short a time ago that this press is the rest of the double tap. */
  unsettled(when: number): boolean {
    if (this.at === -Infinity) { const now = this.look(); return !this.same(now) || [...now.keys()].map(says).join('|') !== this.words; } // changed since the last picture
    return when < Math.max(this.at, this.last) + SAME_PRESS_MS;
  }
  end(): void { this.over = true; this.watch.disconnect(); }
}

/**
 * A double tap on Save closed the form with its first tap; the second then landed on what had been under the button and
 * opened it. A press belongs to what was on the screen when it was made. So when a press closes something:
 *  1. nothing under it can be pressed until the page has settled, however long that takes (`settle`);
 *  2. a click counts only if a press was let through since: one that began on what has closed never ends on the page under it;
 *  3. in the same place, the page can be pressed a moment after it settled: by then the finger is no longer double tapping.
 * Typing in what opened ends all three. Scrolling is never stopped. The keyboard and assistive technology click without a press, so they aren't either.
 *
 * Phase 63 (owner): the same for every button whose place is taken by something else, on a page too: Approve, where the
 * message with its Undo arrives; a row's button, where the next row's slides up. In the place of the last press (`Spot`),
 * whatever was not there when it was pressed can be pressed only once that place has come to rest, and a moment after.
 * What was there stays usable at once: the same button again, and its neighbours (so two presses on a Download save two files: allowed on purpose, owner 2026-12-26). A mouse says itself which click is the
 * second of a double click, so only that one is stopped. Phase 64: the dimmed page around a form that has just opened counts
 * too: the second tap on Add transaction landed on it and closed the form again.
 */
export function installClickThrough(win: Window = window): void {
  let pressed: { cover: Element; x: number; y: number } | null = null;
  /** Set from the moment a pressed cover is gone until the first press that is let through. */
  let closed: Closed | null = null;
  let spot: Spot | null = null;
  /** The press going on now is the rest of a double tap, so nothing that follows from it counts either. */
  let stopped = false;
  let mouse = false;
  const watch = new MutationObserver(() => {
    if (!pressed || pressed.cover.isConnected) return;
    closed = { x: pressed.x, y: pressed.y, page: settle(win), last: 0 };
    pressed = null;
    watch.disconnect();
  });
  const forget = () => { spot?.end(); spot = null; stopped = false; };
  const tooSoon = (e: PointerEvent, c: Closed): boolean => e.timeStamp < c.page.at
    || (Math.hypot(e.clientX - c.x, e.clientY - c.y) < NEAR_PX && e.timeStamp < Math.max(c.page.at, c.last) + SAME_PRESS_MS);
  /** Something that took the place of what was pressed a moment ago. */
  const took = (e: MouseEvent, s: Spot): boolean => {
    const control = controlOf(e.target);
    return !!control && Math.hypot(e.clientX - s.x, e.clientY - s.y) < NEAR_PX && !s.had(control) && s.unsettled(e.timeStamp);
  };
  win.addEventListener('pointerdown', (e) => {
    pressedAt = e.timeStamp;
    if (closed && tooSoon(e, closed)) { closed.last = e.timeStamp; e.stopImmediatePropagation(); return; }
    mouse = e.pointerType === 'mouse';
    stopped = !mouse && !!spot && took(e, spot);
    if (stopped) { spot!.last = e.timeStamp; e.stopImmediatePropagation(); return; }
    closed = null;
    const cover = e.target instanceof Element ? e.target.closest(COVER) : null;
    watch.disconnect();
    pressed = cover && { cover, x: e.clientX, y: e.clientY };
    if (cover) watch.observe(win.document.body, { childList: true, subtree: true });
    // the second press of a mouse's double click is judged by the first one's place (`mousedown` below)
    const near = !!spot && Math.hypot(e.clientX - spot.x, e.clientY - spot.y) < NEAR_PX;
    if (near && mouse && e.timeStamp < spot!.pressedAt + SAME_PRESS_MS) return;
    // a finger on nothing, while something is on its way there: it can arrive before the finger lifts
    if (near && !mouse && !controlOf(e.target) && spot!.unsettled(e.timeStamp)) { spot!.last = e.timeStamp; return; }
    forget();
    if (controlOf(e.target)) spot = new Spot(win, e.clientX, e.clientY);
  }, true);
  // something typed or entered since: what closes now was not closed by the press, and the next press is not the end of a double tap
  for (const type of ['keydown', 'input']) win.addEventListener(type, (e) => { if (type === 'keydown') pressedAt = e.timeStamp; pressed = null; closed = null; forget(); watch.disconnect(); }, true);
  // the person moved the page itself: what is under the finger now was chosen
  for (const type of ['pointercancel', 'wheel']) win.addEventListener(type, forget, { capture: true, passive: true });
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'touchstart']) {
    const touch = type === 'touchstart';
    win.addEventListener(type, (e) => {
      if (type === 'click' && (e as MouseEvent).detail === 0) { pressedAt = e.timeStamp; return; } // the keyboard, or assistive technology
      // a browser decides what a tap was on as the finger lifts, so it is asked again here
      if (type === 'mousedown' && !stopped && spot && (!mouse || (e as MouseEvent).detail > 1)) stopped = took(e as MouseEvent, spot);
      if (!stopped && (!closed || e.timeStamp >= Math.max(closed.page.at, closed.last) + SAME_PRESS_MS)) { if (type === 'click') spot?.follow(); return; }
      e.stopImmediatePropagation();
      if (!touch) e.preventDefault(); // a touch may still scroll
    }, { capture: true, passive: touch });
  }
}
