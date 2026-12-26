import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { mayLeave, mayLeaveDialog } from './unsaved';

/** Minimal history router (no dependency). `search` carries filters, e.g. /transactions?category=cat_groceries. */
interface Loc {
  path: string;
  search: string;
}
const read = (): Loc => ({ path: window.location.pathname, search: window.location.search });
/** Where this entry is in Clarity's own history, so a refused Back can return to it. Null: not numbered yet (a #section link made it). */
const position = (): number | null => (window.history.state as { at?: number } | null)?.at ?? null;
const number = (at: number) => { window.history.replaceState({ at }, '', window.location.href); return at; };
/** `soft`: the next page is built in small parts, so that something that moves (the bottom bar's bubble) goes on moving. */
type Navigate = (to: string, how?: { soft?: boolean }) => void;
/** Phase 62 (review M7): every address that has a page of its own. Any other is said to be not found, never shown as another page. */
const PAGES = new Set(['/', '/transactions', '/transactions/review', '/budget', '/budget/pdf', '/capture', '/planning', '/balance', '/what-if', '/reports', '/insights', '/net-worth', '/ask', '/settings', '/import', '/privacy', '/dev/self-test', '/preview/sign-in']);
export const isPage = (path: string) => PAGES.has(path);
let follow = () => {};
/** The address becomes the start's without a new step in the history: for changes of state that end where the app starts (the sample opens or closes). */
export function addressToStart() {
  window.history.replaceState(window.history.state, '', '/');
  follow();
}
const Ctx = createContext<Loc & { navigate: Navigate; toStart: () => void }>({ path: '/', search: '', navigate: () => {}, toStart: () => {} });

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState(read);
  const shown = useRef(window.location.pathname);
  const moved = useRef(() => {});
  const again = useCallback(() => { shown.current = window.location.pathname; setLoc(read()); }, []);
  const toStart = useCallback(() => { addressToStart(); again(); }, [again]);
  const top = useRef(false);
  // a soft change goes to the top together with its page: before that, the page being left would be seen jumping up
  useLayoutEffect(() => { if (top.current) { top.current = false; window.scrollTo(0, 0); } }, [loc]);
  useEffect(() => {
    // Phase 12B: Back and Forward ask first when they would lose something; staying puts the address back
    let at = position() ?? number(0);
    let returning = false;
    const onPop = () => {
      if (returning) { returning = false; return; }
      const to = position() ?? number(at + 1);
      if (!(window.location.pathname !== shown.current ? mayLeave(true) : mayLeaveDialog())) {
        returning = true;
        window.history.go(at - to);
        return;
      }
      at = to;
      shown.current = window.location.pathname;
      top.current = false;
      setLoc(read());
    };
    moved.current = () => { at = position() ?? at; };
    window.addEventListener('popstate', onPop);
    follow = again;
    return () => { window.removeEventListener('popstate', onPop); follow = () => {}; };
  }, [again]);
  const navigate = useCallback<Navigate>((to, how) => {
    if (to === window.location.pathname + window.location.search + window.location.hash) return;
    const path = new URL(to, window.location.href).pathname;
    if (path !== window.location.pathname && !mayLeave(false)) return;
    window.history.pushState({ at: (position() ?? 0) + 1 }, '', to);
    shown.current = path;
    moved.current();
    const next = read();
    if (how?.soft) { top.current = true; startTransition(() => setLoc(next)); return; }
    top.current = false;
    setLoc(next);
    window.scrollTo(0, 0);
  }, []);
  return <Ctx.Provider value={{ ...loc, navigate, toStart }}>{children}</Ctx.Provider>;
}

export const useRouter = () => useContext(Ctx);

export function Link({ to, children, className, ...rest }: { to: string; children: ReactNode; className?: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate, path } = useRouter();
  return (
    <a
      href={to}
      className={className}
      aria-current={path === to ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
