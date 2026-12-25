import { tr } from '@clarity/shared';
import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Zoom } from '@animate-ui/react/primitives/effects/zoom';
import { Slide } from '@animate-ui/react/primitives/effects/slide';
import { exitMs } from '../lib/motion';
import { NoticeSlot } from './BehindBanner';
import { opensAsSheet, Sheet } from './Sheet';
import { useStill } from './useStill';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** 'page' (Phase 47): slides up over the app and can be pulled down; its children bring the heading, with id `labelId`. */
  variant?: 'dialog' | 'drawer' | 'sky' | 'page';
  /** 'page': shown again after a form over it was cancelled, so it is simply there. */
  still?: boolean;
  className?: string;
  style?: CSSProperties;
  /** The button that opened it, for the sky and a page: Safari does not focus a button when it is tapped, so focus cannot tell. */
  from?: HTMLElement | null;
  /** id for aria-labelledby */
  labelId?: string;
  /** Phase 12B: what is entered here isn't work to keep (filters, a confirmation), so a reload needn't ask. */
  nothingToLose?: boolean;
}

/** Phase 30: what opened each dialog. When one dialog replaces another (Quick add's "More options"), closing the last returns to the first opener. */
const openers = new WeakMap<Element, HTMLElement>();
const DIALOG = '[role="dialog"]';

/**
 * Modal dialog / side drawer with focus trap, Escape to close and focus restore.
 * Closing by Escape, backdrop or the close button plays a short exit first. A dialog that the
 * parent removes itself (for example after saving) disappears immediately: work never waits for motion.
 */
export function Dialog({ title, onClose, children, footer, wide, variant = 'dialog', labelId = 'dlg-title', nothingToLose, from, still, className = '', style }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [sheet] = useState(() => variant !== 'sky' && opensAsSheet()); // Phase 57: on phones, from the bottom
  /** Animate UI's Zoom/Slide pass this to the dialog element (asChild); the focus logic reads ref.current. */
  const setRef = useCallback((el: HTMLElement | null) => { ref.current = el as HTMLDivElement | null; }, []);
  // Keep the latest onClose without re-running the focus effect on every parent render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  // The element that opened the dialog, read during the first render: by the time effects run, a field
  // inside the dialog may already have taken focus (autoFocus), so the effect can no longer see the opener.
  const [opener] = useState(() => from ?? (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null));
  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setTimeout(() => closeRef.current(), exitMs() && (variant === 'sky' ? 240 : variant === 'page' ? 260 : exitMs()));
  }, [variant]);
  useStill(ref, variant === 'sky');
  /** Takes the focus in, and gives it back when it goes. A sheet is on the page a moment later than its component, so it calls this itself. */
  const takeFocus = useCallback(() => {
    const el = ref.current;
    const prev = opener && opener !== document.body && !el?.contains(opener) ? opener : null;
    if (el && opener) openers.set(el, opener);
    // what was entered in the dialog this one replaces came along, so it is still something to lose
    const under = opener?.closest<HTMLElement>(DIALOG);
    if (el && under && !under.isConnected && under.dataset.unsaved && !nothingToLose) el.dataset.unsaved = 'dialog';
    // Respect a field that already took focus (autoFocus); otherwise prefer the first form field.
    if (el && !el.contains(document.activeElement)) {
      // the sky menu is a page of places to go and a transaction's page is there to be read: the name first, then Tab
      const first = variant === 'sky' || variant === 'page' ? null : el.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select, textarea') ?? el.querySelector<HTMLElement>('button:not(.dlg-close)');
      (first ?? el).focus();
    }
    return () => {
      // Back to the opener if it is still on the page (it may have been removed, e.g. a deleted row).
      let back = prev;
      while (back && !back.isConnected) {
        const gone = back.closest(DIALOG);
        back = (gone && openers.get(gone)) || null;
      }
      back?.focus();
    };
  }, [opener, nothingToLose, variant]);
  useEffect(() => {
    if (sheet) return; // Base UI's Drawer listens for these there
    const el = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
        if (f.length === 0) return;
        const a = f[0]!;
        const b = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          b.focus();
        } else if (!e.shiftKey && document.activeElement === b) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    const giveBack = takeFocus();
    return () => { document.removeEventListener('keydown', onKey, true); giveBack(); };
  }, [requestClose, takeFocus, sheet]);
  /** Phase 12B: something was entered here, so a reload or Back would lose it (lib/unsaved). */
  const onInput = () => { if (!nothingToLose && ref.current && !ref.current.dataset.unsaved) ref.current.dataset.unsaved = 'dialog'; };
  /** Where the button that opened it is, so that the sky opens out of it and ✕ lies where it was. */
  const [at] = useState(() => { const r = variant === 'sky' && opener && opener !== document.body ? opener.getBoundingClientRect() : null; return r?.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: 39, y: 39 }; });
  if (sheet) return (
    <Sheet title={title} onClose={onClose} footer={footer} page={variant === 'page'} rests={variant !== 'dialog'} still={!!still} className={className} {...(style ? { style } : {})} labelId={labelId} body={ref} onInput={onInput} takeFocus={takeFocus}>{children}</Sheet>
  );
  if (variant === 'sky') return (
    <div ref={setRef} className={`skymenu ${closing ? 'closing' : ''}`} style={{ '--x': `${at.x}px`, '--y': `${at.y}px` } as CSSProperties} role="dialog" aria-modal="true" aria-labelledby={labelId} tabIndex={-1}>
      <div className="sm-head"><h2 id={labelId}>{title}</h2></div>
      <button className="icon-btn dlg-close" onClick={requestClose} aria-label={tr('Close', 'Cerrar')}><span className="sm-x" aria-hidden>{[5, 12, 19].map((y) => <svg key={y} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={`M4 ${y}h16`} /></svg>)}</span></button>
      <NoticeSlot />
      {children}
    </div>
  );
  if (variant === 'page') return (
    <div className={`overlay page-overlay ${closing ? 'closing' : ''} ${still ? 'still' : ''}`} onClick={(e) => e.target === e.currentTarget && requestClose()}>
      <div ref={setRef} className={`paper ${className}`} style={style} role="dialog" aria-modal="true" aria-labelledby={labelId} tabIndex={-1}>
        <span className="paper-grab" aria-hidden onClick={requestClose} />
        <button className="icon-btn dlg-close" onClick={requestClose} aria-label={tr('Close', 'Cerrar')}><X size={20} /></button>
        <div className="paper-scroll" data-scroll>
          <NoticeSlot />
          {children}
        </div>
        {footer && <div className="paper-foot">{footer}</div>}
      </div>
    </div>
  );
  return (
    <div onInput={onInput} className={`overlay ${variant === 'drawer' ? 'drawer-overlay' : ''} ${closing ? 'closing' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      {variant === 'drawer' ? (
        // Phase 16: the drawer slides in from the side with Animate UI's Slide
        <Slide asChild direction="left" offset={24} ref={setRef}>
        <div className="drawer" role="dialog" aria-modal="true" aria-labelledby={labelId} tabIndex={-1}>
          <div className="dialog-head">
            <h2 className="t-title2" id={labelId}>{title}</h2>
            <button className="icon-btn dlg-close" onClick={requestClose} aria-label={tr('Close', 'Cerrar')}>
              <X size={18} />
            </button>
          </div>
          <NoticeSlot />
          {children}
          {footer && <div className="dialog-foot">{footer}</div>}
        </div>
        </Slide>
      ) : (
        // Phase 16 (owner-approved): the dialog zooms in with Animate UI's Zoom (a spring; none with reduced motion)
        <Zoom asChild initialScale={0.96} ref={setRef}>
          <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelId} tabIndex={-1}>
            <div className="dialog-head">
              <h2 className="t-title2" id={labelId}>{title}</h2>
              <button className="icon-btn dlg-close" onClick={requestClose} aria-label={tr('Close', 'Cerrar')}>
                <X size={18} />
              </button>
            </div>
            <NoticeSlot />
            {children}
            {footer && <div className="dialog-foot">{footer}</div>}
          </div>
        </Zoom>
      )}
    </div>
  );
}

/** Runs once when what is in a dialog is on the page: a sheet's content comes a moment after its component, and after the focus went in. */
export function Shown({ run }: { run: () => void }) {
  useEffect(run, []);
  return null;
}
