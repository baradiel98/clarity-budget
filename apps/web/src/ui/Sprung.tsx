import { motion, useMotionTemplate, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useLayoutEffect, useRef, type CSSProperties, type SVGProps } from 'react';
import { prefersReducedMotion } from '../lib/motion';
import { FILL, SETTLE } from '../lib/springs';

/**
 * Phase 57 (owner): rings and bars move when their figure changes, on a spring, from where they are; never on their own and
 * never because the page scrolled to them. `from`: where a part that has just been added starts.
 */
function useSprung(value: number, from = value): MotionValue<number> {
  const spring = useSpring(from, FILL);
  useLayoutEffect(() => { if (prefersReducedMotion()) spring.jump(value); else spring.set(value); }, [spring, value]);
  return spring;
}

/** The filled part of a track that clips it: it slides, so its round end keeps its shape. `share`: 0 to 1. */
export function Fill({ share, style }: { share: number; style?: CSSProperties }) {
  const x = useTransform(useSprung(share), (v) => `${(v - 1) * 100}%`);
  return <span className="fill-clip"><motion.span className="fill" data-share={share} style={{ ...style, x }} /></span>;
}

/** A piece of a ring: `len` long and `start` from its beginning, on a circle `round` long. */
export function Arc({ len, start = 0, round, fresh, ...rest }: { len: number; start?: number; round: number; fresh?: boolean } & Pick<SVGProps<SVGCircleElement>, 'cx' | 'cy' | 'r' | 'className' | 'stroke' | 'strokeWidth' | 'strokeLinecap'> & { transform: string; 'data-dim'?: true | undefined }) {
  const dash = useMotionTemplate`${useSprung(len, fresh ? 0.01 : len)} ${round}`;
  const offset = useTransform(useSprung(start), (v) => -v);
  // the turn is on a group: Motion writes its own transform on what it draws
  const { transform, ...circle } = rest;
  return <g transform={transform}><motion.circle {...circle} fill="none" strokeDasharray={dash} strokeDashoffset={offset} /></g>;
}

/** Whether this is a later drawing: a part added now grows, one that came with the page is simply there. */
export function useLater(): boolean {
  const later = useRef(false);
  useLayoutEffect(() => { later.current = true; }, []);
  return later.current;
}

/** A bar whose own length is its figure: Motion measures the old and the new one and keeps the corners round on the way. */
export function Bar({ on, className, style }: { on: string | number; className?: string; style: CSSProperties }) {
  return <motion.i aria-hidden layout layoutDependency={on} transition={SETTLE} className={className} style={style} />;
}
