import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { exitMs } from '../lib/motion';
import { useSession } from '../state/session';

interface ToastItem {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  tone?: 'default' | 'error';
  leaving?: boolean;
}

const Ctx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  // Phase 48: a message can name a purchase and its amount, and its Undo belongs to the data it was made in. Neither may
  // outlive that data on the screen: it goes with a lock, and with entering or leaving the sample data. What was not on
  // the screen yet stays: "Backup restored" arrives together with the restored data.
  const { phase } = useSession();
  const store = phase.kind === 'ready' ? phase.store : null;
  const shown = useRef({ store, last: 0 });
  useLayoutEffect(() => {
    const was = shown.current;
    if (was.store && was.store !== store) setItems((xs) => xs.filter((x) => x.id > was.last));
    shown.current = { store, last: items.at(-1)?.id ?? (was.store === store ? was.last : 0) };
  }, [store, items]);
  /** It goes the way it came, also when its button was pressed (Phase 55); the button works once. */
  const leave = useCallback((id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), exitMs());
  }, []);
  const show = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-2), { ...t, id }]);
    setTimeout(() => leave(id), t.action ? 7000 : 4000);
  }, [leave]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toast-host" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.leaving ? 'leaving' : ''}`}>
            <span className={`grow ${t.tone === 'error' ? 'neg' : ''}`}>{t.message}</span>
            {t.action && (
              <button
                className="btn btn-sm btn-secondary"
                disabled={!!t.leaving}
                onClick={() => {
                  t.action!.run();
                  leave(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
