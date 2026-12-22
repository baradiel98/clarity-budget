import { tr } from '@clarity/shared';
import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Zoom } from '@animate-ui/react/primitives/effects/zoom';
import { Slide } from '@animate-ui/react/primitives/effects/slide';
import { exitMs } from '../lib/motion';
import { NoticeSlot } from './BehindBanner';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  variant?: 'dialog' | 'drawer';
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
export function Dialog({ title, onClose, children, footer, wide, variant = 'dialog', labelId = 'dlg-title', nothingToLose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  /** Animate UI's Zoom/Slide pass this to the dialog element (asChild); the focus logic reads ref.current. */
  const setRef = useCallback((el: HTMLElement | null) => { ref.current = el as HTMLDivElement | null; }, []);
  // Keep the latest onClose without re-running the focus effect on every parent render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  // The element that opened the dialog, read during the first render: by the time effects run, a field
  // inside the dialog may already have taken focus (autoFocus), so the effect can no longer see the opener.
  const [opener] = useState(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null));
  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setTimeout(() => closeRef.current(), exitMs());
  }, []);
  useEffect(() => {
    const el = ref.current;
    const prev = opener && opener !== document.body && !el?.contains(opener) ? opener : null;
    if (el && opener) openers.set(el, opener);
    // what was entered in the dialog this one replaces came along, so it is still something to lose
    const from = opener?.closest<HTMLElement>(DIALOG);
    if (el && from && !from.isConnected && from.dataset.unsaved && !nothingToLose) el.dataset.unsaved = 'dialog';
    // Respect a field that already took focus (autoFocus); otherwise prefer the first form field.
    if (el && !el.contains(document.activeElement)) {
      const first = el.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select, textarea') ?? el.querySelector<HTMLElement>('button:not(.dlg-close)');
      (first ?? el).focus();
    }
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
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // Back to the opener if it is still on the page (it may have been removed, e.g. a deleted row).
      let back = prev;
      while (back && !back.isConnected) {
        const gone = back.closest(DIALOG);
        back = (gone && openers.get(gone)) || null;
      }
      back?.focus();
    };
  }, [requestClose, opener, nothingToLose]);
  /** Phase 12B: something was entered here, so a reload or Back would lose it (lib/unsaved). */
  const onInput = () => { if (!nothingToLose && ref.current && !ref.current.dataset.unsaved) ref.current.dataset.unsaved = 'dialog'; };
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
