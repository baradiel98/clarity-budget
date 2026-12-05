import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { attachLiquidGlass } from './liquidGlass';

/**
 * Phase 10I: the phone tab bar. A liquid-glass capsule (web approximation) with a lighter glass "lens" on the current
 * tab. Press and slide left or right to move the lens; letting go opens the tab under it (tapping still works).
 * Scrolling down slides the tabs away; any scroll up, the top or the end of the page, a page change or keyboard focus
 * brings them back. The add button (`after`) never hides.
 */
export function TabBar({ path, tabs, onPick, after, label }: {
  path: string;
  tabs: { to: string; node: ReactNode }[];
  onPick: (to: string) => void;
  after: ReactNode;
  label: string;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);
  const [lens, setLens] = useState<{ x: number; w: number } | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const drag = useRef<{ x0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const active = tabs.findIndex((t) => t.to === path || (t.to !== '/' && path.startsWith(t.to)));

  // sub-pixel geometry (offsetLeft/offsetWidth round, which left the lens up to 1 px off tabs of fractional width)
  const rects = () => {
    const bar = barRef.current;
    if (!bar) return [];
    const left = bar.getBoundingClientRect().left + bar.clientLeft;
    return [...bar.querySelectorAll<HTMLElement>('.tab')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left - left, w: r.width }; });
  };
  const nearest = (x: number) => {
    const r = rects();
    let best = 0;
    r.forEach((t, i) => { if (Math.abs(t.x + t.w / 2 - x) < Math.abs(r[best]!.x + r[best]!.w / 2 - x)) best = i; });
    return best;
  };

  // the lens sits on the current tab (none on pages that are not tabs)
  useLayoutEffect(() => {
    const measure = () => { const r = rects(); setLens(active >= 0 && r[active] ? r[active]! : null); };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    // the tabs too: a tab can change width without the bar changing (e.g. the current name's font weight finishing loading)
    if (barRef.current) [barRef.current, ...barRef.current.querySelectorAll('.tab')].forEach((e) => ro?.observe(e));
    return () => ro?.disconnect();
  }, [active]);

  // hide on scroll down, show on scroll up / top / end; a page change shows it
  useEffect(() => {
    let last = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY, d = y - last;
        const end = y + window.innerHeight >= document.documentElement.scrollHeight - 4;
        if (y < 40 || d < -6 || end) setHidden(false);
        else if (d > 6) setHidden(true);
        last = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => setHidden(false), [path]);

  // Phase 16c: rim refraction on the bar and on Add (Chromium only; elsewhere the stylesheet's glass stays as is)
  useEffect(() => {
    const cleanups = [barRef.current, navRef.current?.querySelector<HTMLElement>('.tab-add')]
      .filter((e): e is HTMLElement => !!e)
      .map((e) => attachLiquidGlass(e));
    return () => cleanups.forEach((c) => c());
  }, []);

  const onDown = (e: React.PointerEvent) => { drag.current = { x0: e.clientX, moved: false }; };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !barRef.current) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) > 8) { d.moved = true; barRef.current.setPointerCapture(e.pointerId); }
    if (d.moved) setDragX(e.clientX - barRef.current.getBoundingClientRect().left);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || !barRef.current) return;
    const i = nearest(e.clientX - barRef.current.getBoundingClientRect().left);
    setDragX(null);
    suppressClick.current = true; // the release is the choice; ignore the click that follows
    onPick(tabs[i]!.to);
  };

  const r = dragX !== null ? rects() : [];
  const hover = dragX !== null ? nearest(dragX) : -1;
  const lensStyle = dragX !== null && r[hover]
    ? { transform: `translateX(${Math.max(r[0]!.x, Math.min(dragX - r[hover]!.w / 2, r[r.length - 1]!.x))}px)`, width: r[hover]!.w }
    : lens ? { transform: `translateX(${lens.x}px)`, width: lens.w } : null;

  return (
    <nav ref={navRef} className={`tabnav ${hidden ? 'tabs-hidden' : ''}`} aria-label={label} onFocus={() => setHidden(false)}>
      <div
        ref={barRef}
        className={`tabbar ${dragX !== null ? 'dragging' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; setDragX(null); }}
        onDragStart={(e) => e.preventDefault()} // links would otherwise start a native drag and cancel the pointer
        onClickCapture={(e) => { if (suppressClick.current) { suppressClick.current = false; e.preventDefault(); e.stopPropagation(); } }}
      >
        {lensStyle && <i className="tab-lens" aria-hidden style={lensStyle} />}
        {tabs.map((t) => <span key={t.to} style={{ display: 'contents' }}>{t.node}</span>)}
      </div>
      {after}
    </nav>
  );
}
