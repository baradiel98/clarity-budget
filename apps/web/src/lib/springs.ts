import type { Transition } from 'motion/react';

/** Phase 57: the springs everything uses. Entering settles in 300 to 450 ms; leaving is always quicker. */
/** The selection of a segmented control, a tab or a week (owner: stiffness about 400, damping about 30). */
export const SLIDE: Transition = { type: 'spring', stiffness: 400, damping: 30 };
/** Rows, cards and what is below them, moving to their new place; critically damped, so text never overshoots. */
export const SETTLE: Transition = { type: 'spring', stiffness: 420, damping: 40 };
/** A row that goes. */
export const LEAVE: Transition = { duration: 0.16, ease: [0.4, 0, 1, 1] };
/** Rings and bars going to a new value. */
export const FILL = { stiffness: 170, damping: 26 } as const;
/** A tick, a badge or an icon that takes another's place: short, with a little life. */
export const POP: Transition = { type: 'spring', stiffness: 600, damping: 22 };
/** Digits. */
export const NUMBER_MS = 450;
/** The same feel for CSS and NumberFlow: stiffness 420, damping 34, over 450 ms (sampled 25 times). */
export const SPRING_CSS = 'linear(0, 0.06, 0.193, 0.35, 0.503, 0.638, 0.748, 0.834, 0.897, 0.941, 0.971, 0.99, 1.001, 1.007, 1.009, 1.009, 1.008, 1.007, 1.006, 1.004, 1.003, 1.002, 1.001, 1.001, 1)';
