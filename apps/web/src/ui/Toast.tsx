import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '@clarity/shared';
import { Check } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useSession } from '../state/session';
import { Pop } from './Pop';

interface Message { message: string; tone?: 'default' | 'error' }
/** `done`: something is now recorded, paid or confirmed: a small tick springs in beside the words. */
interface ToastItem extends Message {
  done?: boolean;
  /** What it did is said in the same message, in its place: "Added Shop" turns into "Undone: Added Shop". Nothing said: the message goes. */
  action?: { label: string; run: () => void | Promise<Message | void> };
}

const Ctx = createContext<(t: ToastItem) => void>(() => {});

/** An amount and its sign stay on one line: "−" alone at a line's end reads as a dash. */
const whole = (text: string) => text.split(/([−+-]?[$€£¥]\d[\d.,]*\d|[−+-]?[$€£¥]\d)/).map((t, i) => (i % 2 ? <span key={i} className="nowrap">{t}</span> : t));

/**
 * Messages after something was saved, added or deleted. Phase 57 (owner): drawn and moved by Sonner, over the tabs, in the
 * app's own glass. What follows from a message changes that message instead of adding a second one.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<readonly number[]>([]);
  const seq = useRef(0);
  // Phase 48: a message can name a purchase and its amount, and its Undo belongs to the data it was made in. Neither may
  // outlive that data on the screen: it goes with a lock, and with entering or leaving the sample data. What was not on
  // the screen yet stays: "Backup restored" arrives together with the restored data.
  const { phase } = useSession();
  const store = phase.kind === 'ready' ? phase.store : null;
  const shown = useRef({ store, last: 0 });
  useLayoutEffect(() => {
    const was = shown.current;
    if (was.store && was.store !== store) for (const id of ids) if (id <= was.last) {
      document.querySelector<HTMLElement>(`.toast-${id}`)?.setAttribute('hidden', ''); // at once: its way out would still be read over the lock screen
      toast.dismiss(id);
    }
    shown.current = { store, last: ids.at(-1) ?? (was.store === store ? was.last : 0) };
  }, [store, ids]);
  const show = useCallback((t: ToastItem) => {
    const id = ++seq.current;
    const gone = () => setIds((xs) => xs.filter((x) => x !== id));
    const draw = (m: ToastItem) => toast(<span key={m.message} className="toast-text">{m.done && <Pop on="done" now className="toast-ok"><Check size={15} strokeWidth={3} /></Pop>}<span>{whole(m.message)}</span></span>, {
      id, duration: m.action ? 7000 : 4000, className: `toast toast-${id}`, onDismiss: gone, onAutoClose: gone,
      classNames: { content: `grow ${m.tone === 'error' ? 'neg' : ''}`, actionButton: 'btn btn-sm btn-secondary' },
      action: m.action && { label: m.action.label, onClick: (e) => { e.preventDefault(); void press(m.action!); } },
    });
    let pressed = false; // the button works once
    const press = async (action: NonNullable<ToastItem['action']>) => {
      if (pressed) return;
      pressed = true;
      const then = await action.run();
      if (then) draw(then); else toast.dismiss(id);
    };
    toast.dismiss(id - 1); // one at a time: a pile would cover what is under it, and only the newest change can still be undone
    setIds((xs) => [...xs, id]);
    draw(t);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <Toaster className="toast-host" position="bottom-center" expand gap={8} visibleToasts={3} containerAriaLabel={tr('Messages', 'Mensajes')} toastOptions={{ unstyled: true }} />
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
