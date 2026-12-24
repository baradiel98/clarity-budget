import { Layers } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '@clarity/shared';
import { useSession } from '../state/session';

/** Phase 11C: the places where the message can stand: the page, then each open dialog. The newest one has it. */
let slots: HTMLElement[] = [];
const listeners = new Set<() => void>();
const setSlots = (next: HTMLElement[]) => { slots = next; for (const fn of listeners) fn(); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const topSlot = () => slots.at(-1) ?? null;
/** The place that is on top now: the page, the unlock page or the newest dialog. */
export const useTopSlot = () => useSyncExternalStore(subscribe, topSlot);

/** An empty place in the layout (it takes no room until the message is in it). */
export function NoticeSlot() {
  const ref = useCallback((el: HTMLDivElement) => {
    setSlots([...slots, el]);
    return () => setSlots(slots.filter((x) => x !== el));
  }, []);
  return <div className="behind-slot" ref={ref} />;
}

/** Phase 11B: another tab saved while a form is open here. The form stays; the numbers are marked as out of date. */
export function BehindBanner() {
  const { behind, showLatest } = useSession();
  const slot = useTopSlot();
  const ref = useRef<HTMLDivElement>(null);
  // the message makes its own room; if the field being typed in was scrolled up to where the message stays, bring it down
  useLayoutEffect(() => {
    const field = document.activeElement;
    if (!behind || !ref.current || !field?.matches('input, select, textarea')) return;
    const hidden = ref.current.getBoundingClientRect().bottom + 8 - field.getBoundingClientRect().top;
    if (hidden > 0 && field.getBoundingClientRect().bottom > 0) (ref.current.closest('[role="dialog"]') ?? document.scrollingElement)?.scrollBy(0, -hidden);
  }, [behind, slot]);
  if (!behind || !slot) return null;
  return createPortal(
    <div className="behind-notice" role="status" data-testid="behind-banner" ref={ref}>
      <Layers size={16} aria-hidden />
      <span>{tr('These numbers are out of date: changed in another tab. Show latest closes what you have open.', 'Estas cifras están desactualizadas: hubo cambios en otra pestaña. Ver lo más reciente cierra lo que tienes abierto.')}</span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void showLatest()}>{tr('Show latest', 'Ver lo más reciente')}</button>
    </div>,
    slot,
  );
}
