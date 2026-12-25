import { motion } from 'motion/react';
import { SLIDE } from '../lib/springs';

/**
 * Phase 57 (owner): what marks the chosen option of a control is one thing that slides from the old one to the new one, a
 * Motion shared element with a spring; it never fades out and in, and tapping on the way sends it on from where it is. It lies
 * inside the chosen option, under its name. `group` names the control, `value` what is chosen: it is only measured when that
 * changes, so it doesn't stir when something else on the page moves. The radius is inline for Motion to keep it round.
 */
export function SlideMark({ group, value, radius, className }: { group: string; value: string; radius: number; className: string }) {
  return <motion.span aria-hidden layoutId={group} layoutDependency={value} transition={SLIDE} className={`slide-mark ${className}`} style={{ borderRadius: radius }} />;
}
