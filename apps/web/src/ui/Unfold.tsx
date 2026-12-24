import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';

const EASE = [0.16, 1, 0.3, 1] as const; // --ease-out
/**
 * Phase 31: the one way a part opened by a button opens and closes (the phone's ui/Unfold.tsx; `<details>` already does the
 * same in base.css). It grows from its top edge to its own height and shrinks back; at rest nothing is clipped, and closed
 * it is not on the page. Its content is complete from the first frame. With reduced motion it opens and closes at once.
 */
export function Unfold({ open, children }: { open: boolean; children: ReactNode | (() => ReactNode) }) {
  const [openAtStart] = useState(open);
  return (
    <AnimatePresence initial={false}>
      {open && <Unfolding key="in" resting={openAtStart}>{typeof children === 'function' ? children() : children}</Unfolding>}
    </AnimatePresence>
  );
}

/** Clipped only while it moves. Motion's own `transitionEnd` was lost about one time in nine, and the part then stayed clipped; its "complete" always comes. */
function Unfolding({ resting, children }: { resting: boolean; children: ReactNode }) {
  const still = useReducedMotion();
  const present = useIsPresent();
  const [rested, setRested] = useState(resting);
  return (
    // flow-root: margins inside stay inside at rest as they do while it moves, so the end of the movement is not a small jump
    <motion.div style={{ display: 'flow-root', overflow: rested && present ? 'visible' : 'hidden' }} onAnimationStart={() => setRested(false)} onAnimationComplete={() => setRested(true)}
      initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0, transition: { duration: still ? 0 : 0.2, ease: EASE } }} transition={{ duration: still ? 0 : 0.32, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/**
 * A group that has nothing left closes up as a whole, with the row that was its last still in it (inside AnimatePresence).
 * Without it the group would go in one frame and what is below would jump.
 */
export function LeavingPart({ children, ...rest }: { children: ReactNode; className?: string; testId?: string; labelledBy?: string }) {
  const still = useReducedMotion();
  const present = useIsPresent();
  return (
    <motion.div className={rest.className} data-testid={rest.testId} role={rest.labelledBy ? 'region' : undefined} aria-labelledby={rest.labelledBy} inert={!present} initial={false}
      style={{ overflow: present ? 'visible' : 'hidden' }} exit={{ height: 0, opacity: 0, marginBottom: 0, transition: { duration: still ? 0 : 0.24, ease: EASE } }}>
      {children}
    </motion.div>
  );
}

/** A list you work through (inside AnimatePresence): a row that is dealt with closes up; while it does, nothing in it can be reached. */
export function LeavingItem({ children, className, testId }: { children: ReactNode; className: string; testId: string }) {
  const still = useReducedMotion();
  const present = useIsPresent();
  return (
    <motion.li className={className} data-testid={testId} inert={!present} initial={false} style={{ overflow: present ? 'visible' : 'hidden' }}
      exit={{ height: 0, opacity: 0, paddingTop: 0, paddingBottom: 0, transition: { duration: still ? 0 : 0.24, ease: EASE } }}>
      {children}
    </motion.li>
  );
}
