import { SPRING_CSS } from '../lib/springs';

/** What gives way under a finger. Not what is dragged or draws its own press: the sun, the bottom bar's tabs, the maps and rings. */
const TAPPABLE = 'button, a[href], summary, [role="button"], [role="menuitem"], label:has(> input:is([type="checkbox"], [type="radio"]))';
const NOT = ':disabled, [aria-disabled="true"], .tabbar *, .sun, .orb, .behind, [data-press="own"]';
const DEEP = '0.97';

/**
 * Phase 57 (owner): everything tappable goes to 0.97 under the finger and springs back when let go. One listener for the whole
 * page, on the `scale` property alone: it never touches an element's own `transform` or transitions, it is run by the browser off
 * the main thread, and it always starts from where the element is, so fast taps never queue. Nothing moves with reduced motion.
 */
export function installPress(root: Document = document): void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let held: { el: HTMLElement; x: number; y: number; wait: number; run: Animation | null } | null = null;
  const go = (el: HTMLElement, to: string, ms: number, easing: string) => {
    const from = getComputedStyle(el).scale;
    for (const a of el.getAnimations()) if (a.id === 'press') a.cancel();
    const run = el.animate([{ scale: from === 'none' ? '1' : from }, { scale: to }], { duration: ms, easing, fill: to === '1' ? 'none' : 'forwards' });
    run.id = 'press';
    return run;
  };
  const down = (el: HTMLElement) => go(el, DEEP, 110, 'ease-out');
  const release = (tapped: boolean) => {
    if (!held) return;
    const { el, wait, run } = held;
    held = null;
    clearTimeout(wait);
    if (run) go(el, '1', 380, SPRING_CSS);
    else if (tapped && el.isConnected) void down(el).finished.then(() => { if (held?.el !== el) go(el, '1', 380, SPRING_CSS); }, () => {}); // a tap too quick to have shown
  };
  root.addEventListener('pointerdown', (e) => {
    release(false);
    if (still.matches || e.button !== 0 || !(e.target instanceof Element)) return;
    const el = e.target.closest<HTMLElement>(TAPPABLE);
    if (!el || el.matches(NOT) || e.target.closest('input:not([type="checkbox"], [type="radio"]), select, textarea')) return;
    const now = { el, x: e.clientX, y: e.clientY, wait: 0, run: null as Animation | null };
    held = now;
    // a finger may be starting to scroll: that takes the touch away within a moment, and then nothing moves
    if (e.pointerType === 'mouse') now.run = down(el); else now.wait = window.setTimeout(() => { now.run = down(el); }, 45);
  }, { passive: true });
  root.addEventListener('pointermove', (e) => { if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 12) release(false); }, { passive: true });
  root.addEventListener('pointerup', () => release(true), { passive: true });
  root.addEventListener('pointercancel', () => release(false), { passive: true });
  root.addEventListener('dragstart', () => release(false), { passive: true });
}
