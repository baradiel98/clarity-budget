import { motion } from '@clarity/design-system';

/** True when the person asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Phase 55: a new colour, or light and dark, blends in over the whole page (base.css `::view-transition`): the browser fades a picture
 * of the page as it was. At once with reduced motion, and in browsers without it.
 */
export function blend(change: () => void): void {
  if (prefersReducedMotion() || typeof document.startViewTransition !== 'function' || document.visibilityState !== 'visible') { change(); return; }
  const t = document.startViewTransition(change);
  t.ready.catch(() => undefined); t.finished.catch(() => undefined); // skipped (another one began): the change itself is made either way
}

/** How long an exit animation runs before the element is removed (0 with reduced motion). */
export function exitMs(): number {
  return prefersReducedMotion() ? 0 : motion.fast;
}
