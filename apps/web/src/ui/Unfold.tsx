import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { Children, Component, createRef, isValidElement, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { beforeMove } from '../lib/moves';
import { LEAVE, SETTLE } from '../lib/springs';

/** A mark in a part that changes: when `when` changes, what is around it slides to its new place (lib/moves.ts). */
export class Moves extends Component<{ when: unknown; within?: RefObject<HTMLElement | null> | undefined }> {
  private mark = createRef<HTMLElement>();
  /** What leaves is lifted out of the flow and stays where it is in here: a moving card around it would otherwise become its frame half-way. */
  private box() { return this.props.within?.current ?? this.mark.current?.parentElement ?? null; }
  override componentDidMount() { const box = this.box(); if (box && getComputedStyle(box).position === 'static') box.style.position = 'relative'; }
  override getSnapshotBeforeUpdate(prev: { when: unknown }) { return prev.when !== this.props.when ? beforeMove(this.box()) : null; }
  override componentDidUpdate(_p: unknown, _s: unknown, end: (() => void) | null) { end?.(); }
  override render() { return this.props.within ? null : <i ref={this.mark} hidden data-mark="" />; }
}

/** Phase 57: the rows of a list that changes: a new one fades in where it belongs, one that goes fades out, the others slide. */
export function Rows({ children, within, wait }: { children: ReactNode; /** the list they are in, where a mark of its own would count as a row (Listed) */ within?: RefObject<HTMLElement | null>; /** the new one comes when the old one has gone */ wait?: boolean }) {
  const keys = Children.toArray(children).map((c) => (isValidElement(c) ? c.key : '')).join('|');
  return <><AnimatePresence initial={false} mode={wait ? 'wait' : 'sync'}>{children}</AnimatePresence><Moves when={keys} within={within} /></>;
}

/** A `<ul>`, `<ol>` or `<tbody>` with such rows. A new `anew` (a filter, a search) puts the new rows there at once. */
export function Listed({ as: Tag = 'ul', anew, children, ...rest }: { as?: 'ul' | 'ol' | 'tbody'; anew?: string; children: ReactNode; className?: string; 'data-testid'?: string; 'aria-label'?: string }) {
  const box = useRef<HTMLElement>(null);
  return <Tag ref={box as RefObject<never>} {...rest} style={{ position: 'relative' }}><Rows key={anew} within={box}>{children}</Rows></Tag>;
}

/** Something that leaves takes no room any more from the first moment, so what is below can close up while it fades. */
function useGone(present: boolean, stay = false) {
  const ref = useRef<HTMLElement>(null), at = useRef<CSSProperties | null>(null);
  const el = ref.current;
  if (present || stay) at.current = null;
  else if (!at.current && el) at.current = { position: 'absolute', top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight, margin: 0, boxSizing: 'border-box' };
  return [ref as RefObject<never>, at.current ?? {}] as const;
}

const COME = { initial: { opacity: 0, y: -8 }, animate: { opacity: 1, y: 0 }, transition: { ...SETTLE, opacity: { duration: 0.2, delay: 0.06 } } };
const GO = { exit: { opacity: 0, transition: LEAVE } };

/**
 * Phase 31: the one way a part opened by a button opens and closes. Its content is complete from the first frame and fades in while
 * what is below makes room; closed, it is not on the page. With reduced motion it only fades.
 */
export function Unfold({ open, children }: { open: boolean; children: ReactNode | (() => ReactNode) }) {
  return <Rows>{open && <Unfolding key="in">{typeof children === 'function' ? children() : children}</Unfolding>}</Rows>;
}

function Unfolding({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const [ref, gone] = useGone(present);
  return <motion.div ref={ref} data-moving="" inert={!present} style={{ display: 'flow-root', ...gone }} {...COME} {...GO}>{children}</motion.div>;
}

/** A row of a list that changes (inside Rows). A whole list or group can be one too, so it goes with its last row. */
export function MovingRow({ children, as = 'div', className, testId, id, labelledBy, stay }: { children: ReactNode; as?: 'div' | 'li'; className?: string; testId?: string; /** of a transaction: what finds its row */ id?: string; labelledBy?: string; /** it keeps its room until it has gone */ stay?: boolean }) {
  const present = useIsPresent();
  const [ref, gone] = useGone(present, stay);
  const Tag = motion[as];
  return (
    <Tag ref={ref} data-moving="" className={className} data-row={id} data-testid={testId} data-leaving={present ? undefined : ''} role={labelledBy ? 'region' : undefined} aria-labelledby={labelledBy} inert={!present} style={{ minWidth: 0, ...gone }} {...COME} {...GO}>
      {children}
    </Tag>
  );
}
