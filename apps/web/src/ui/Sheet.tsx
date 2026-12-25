import { Drawer } from '@base-ui/react/drawer';
import { tr } from '@clarity/shared';
import { X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { NoticeSlot } from './BehindBanner';

const PHONE = '(max-width: 560px)';
/** Whether a dialog opens as a sheet from the bottom: read when it opens, so turning the phone never rebuilds a form. */
export const opensAsSheet = () => typeof window !== 'undefined' && window.matchMedia(PHONE).matches;

/** When the last sheet was taken away; one that takes its place in the same moment keeps the page dimmed instead of dimming it again. */
let goneAt = -Infinity;

/**
 * Phase 57 (owner): on phones every dialog is a sheet that springs up from the bottom over the blurred, dimmed app, which steps
 * back a little (styles/sheet.css). Base UI's Drawer brings the drag with its speed, the resting places, Escape, the tap
 * outside, the focus trap and the names for screen readers. What is tall can also rest half-way.
 */
export function Sheet({ title, onClose, children, footer, page, rests, still, className = '', style, labelId, body, onInput, takeFocus }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; page: boolean; /** It is there to be read, so it can also rest half-way when it is tall. A form can't: its buttons belong with it. */ rests: boolean; still?: boolean; className?: string; style?: CSSProperties; labelId: string;
  body: RefObject<HTMLDivElement | null>; onInput: () => void; takeFocus: () => () => void;
}) {
  const [open, setOpen] = useState(!!still); // opened just after it is there, so that it springs up
  useLayoutEffect(() => setOpen(true), []);
  const [snap, setSnap] = useState<Drawer.Root.SnapPoint | null>(1);
  const [tall, setTall] = useState(false);
  const openRef = useRef(open);
  const here = useRef<HTMLElement>(null);
  openRef.current = open;
  const mounted = useCallback(({ sheet: el, back }: Parts) => {
    const main = document.getElementById('main');
    if (here.current?.closest('.main-inner')) el.dataset.ofPage = ''; // it is drawn over everything, but belongs to this page: Back would lose it (lib/unsaved)
    if (rests) setTall(el.offsetHeight > window.innerHeight * 0.72);
    if (main) main.style.transformOrigin = `50% ${window.innerHeight / 2 - main.getBoundingClientRect().top}px`; // it steps back from the middle of the screen, wherever the page is scrolled to
    if (performance.now() - goneAt < 80) back.setAttribute('data-now', '');
  }, [rests]);
  const removed = useCallback(({ view, back }: Parts) => {
    goneAt = performance.now();
    if (openRef.current) leave(view, back);
  }, []);
  const half = tall && snap !== 1;
  return (
    <><i ref={here} hidden /><Drawer.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(now) => { if (!now) onClose(); }} swipeDirection="down"
      {...(tall ? { snapPoints: [0.55, 1], snapPoint: snap, onSnapPointChange: setSnap } : {})}>
      <Drawer.Portal>
        <Drawer.Backdrop className="sheet-back" data-half={half || undefined} data-tall={tall || undefined} />
        <Drawer.Viewport className="sheet-view">
          <Drawer.Popup ref={body} className={`sheet ${page ? 'sheet-page' : ''}`} style={style} data-still={still || undefined} data-half={half || undefined} data-tall={tall || undefined} aria-modal="true" aria-labelledby={labelId}
            initialFocus={false} finalFocus={false} onInput={onInput} tabIndex={-1}>
            <Life in={mounted} out={removed} focus={takeFocus} />
            {page ? (
              <div className={`paper ${className}`}>
                <Drawer.Close className="icon-btn dlg-close" aria-label={tr('Close', 'Cerrar')}><X size={20} /></Drawer.Close>
                <div className="paper-scroll" data-scroll><NoticeSlot />{children}</div>
                {footer && <div className="paper-foot">{footer}</div>}
              </div>
            ) : (
              <div className="dialog">
                <div className="dialog-head">
                  <h2 className="t-title2" id={labelId}>{title}</h2>
                  <Drawer.Close className="icon-btn dlg-close" aria-label={tr('Close', 'Cerrar')}><X size={18} /></Drawer.Close>
                </div>
                <NoticeSlot />
                {children}
                {footer && <div className="dialog-foot">{footer}</div>}
              </div>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root></>
  );
}

interface Parts { sheet: HTMLElement; view: HTMLElement; back: HTMLElement }

/**
 * The grabber, and what is done when the sheet comes and goes. The sheet is on the page a moment after its component is, so that is
 * done from inside it; and from the page itself, since React gives out the refs around it later and takes them back earlier.
 */
function Life({ in: come, out: go, focus }: { in: (p: Parts) => void; out: (p: Parts) => void; focus: () => () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const sheet = ref.current!.closest<HTMLElement>('.sheet')!, view = sheet.closest<HTMLElement>('.sheet-view')!;
    const parts = { sheet, view, back: view.parentElement!.querySelector<HTMLElement>('.sheet-back')! };
    come(parts);
    return () => go(parts);
  }, [come, go]);
  useEffect(() => focus(), [focus]);
  return <span ref={ref} className="sheet-grab" aria-hidden />;
}

/**
 * The app takes a form away as soon as it is saved. What is then seen going down is a picture of it: nothing in it can be used or
 * is read out, and work never waits for it. None when the whole app goes (a lock): no figure stays on the screen after that.
 */
function leave(view: HTMLElement, back: HTMLElement) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const picture = view.cloneNode(true) as HTMLElement, dim = back.cloneNode(true) as HTMLElement;
  const at = [...view.querySelectorAll<HTMLElement>('.dialog, .paper-scroll')].map((el) => el.scrollTop);
  const typed = [...view.querySelectorAll<HTMLInputElement>('input, textarea, select')].map((el) => [el.value, el.checked] as const);
  queueMicrotask(() => {
    if (view.isConnected || !document.getElementById('main')) return;
    for (const el of [picture, dim, ...picture.querySelectorAll('*')]) for (const a of ['id', 'data-testid', 'role', 'aria-label', 'aria-labelledby', 'aria-modal', 'data-unsaved', 'name', 'for']) el.removeAttribute(a);
    picture.querySelectorAll<HTMLInputElement>('input, textarea, select').forEach((el, i) => { el.value = typed[i]![0]; el.checked = typed[i]![1]; });
    for (const el of [picture, dim]) { el.inert = true; el.setAttribute('aria-hidden', 'true'); el.style.pointerEvents = 'none'; }
    const next = document.querySelector('.sheet-view');
    document.body.prepend(...(next ? [picture] : [dim, picture])); // under the one that takes its place
    picture.querySelectorAll<HTMLElement>('.dialog, .paper-scroll').forEach((el, i) => { el.scrollTop = at[i]!; });
    const sheet = picture.querySelector<HTMLElement>('.sheet')!;
    const how: KeyframeAnimationOptions = { duration: still ? 120 : 220, easing: still ? 'linear' : 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' };
    dim.animate({ opacity: 0 }, how);
    const run = sheet.animate(still ? { opacity: 0 } : { transform: 'translateY(calc(100% + 2px))' }, how);
    const clear = () => { picture.remove(); dim.remove(); };
    run.finished.then(clear, clear);
  });
}
