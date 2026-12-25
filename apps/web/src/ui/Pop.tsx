import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { POP } from '../lib/springs';
import { useLater } from './Sprung';

/** Phase 57: an icon that stands for a state springs in when the state changes (never when the page opens). `on`: the state. */
export function Pop({ on, now, className, children }: { on: string; now?: boolean; className?: string; children: ReactNode }) {
  const later = useLater();
  return <motion.span key={on} aria-hidden className={`pop ${className ?? ''}`} initial={later || now ? { scale: 0.4, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={POP}>{children}</motion.span>;
}
