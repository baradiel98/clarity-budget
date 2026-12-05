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
  // Phase 18b: every tab's width is worked out here (not left to the browser), so the tabs, the current name and the lens
  // all move on one curve, and the lens is always exactly as wide as the current tab (its full name always fits)
  const [geo, setGeo] = useState<{ x: number[]; w: number[]; pad: number; inner: number } | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const drag = useRef<{ x0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const active = tabs.findIndex((t) => t.to === path || (t.to !== '/' && path.startsWith(t.to)));

  const geoRef = useRef(geo);
  geoRef.current = geo;
  const nearest = (x: number) => {
    const g = geoRef.current;
    if (!g) return 0;
    let best = 0;
    g.x.forEach((tx, i) => { if (Math.abs(tx + g.w[i]! / 2 - x) < Math.abs(g.x[best]! + g.w[best]! / 2 - x)) best = i; });
    return best;
  };

  // Widths: the current tab is as wide as its icon, the gap, its whole name and 16 px either side; the others share the
  // rest. The owner wants the whole name always, so on narrow screens the side space and the gap shrink first (16 → 6 px,
  // 6 → 4 px) to keep the other tabs ≥ 44 px; the name itself is never cut or hidden.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const compute = () => {
      const tabs = [...bar.querySelectorAll<HTMLElement>('.tab')];
      const n = tabs.length;
      if (!n) return;
      const cs = getComputedStyle(bar);
      const pad = parseFloat(cs.paddingLeft) || 0;
      const inner = bar.clientWidth - pad - (parseFloat(cs.paddingRight) || 0);
      let w = tabs.map(() => inner / n);
      const label = active >= 0 ? tabs[active]!.querySelector<HTMLElement>('.tab-label') : null;
      if (label) {
        const lw = Math.ceil(label.scrollWidth) + 1; // the name's natural width (it is clipped while it opens)
        const fits = (side: number, gap: number) => ({ side, gap, want: side * 2 + 24 + gap + lw });
        const tries = [fits(16, 6), fits(14, 6), fits(12, 6), fits(10, 4), fits(8, 4), fits(6, 4)];
        const pick = tries.find((t) => (inner - t.want) / (n - 1) >= 44) ?? tries[tries.length - 1]!;
        const rest = (inner - pick.want) / (n - 1);
        w = tabs.map((_, i) => (i === active ? pick.want : rest));
        tabs[active]!.style.setProperty('--lw', `${lw}px`);
        tabs[active]!.style.setProperty('--tab-gap', `${pick.gap}px`);
      }
      const x: number[] = [];
      w.reduce((acc, wi) => { x.push(acc); return acc + wi; }, pad);
      tabs.forEach((t, i) => { t.style.width = `${w[i]}px`; });
      setGeo({ x, w, pad, inner });
    };
    compute();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(compute) : null;
    ro?.observe(bar);
    // a web font finishing loading changes the name's width without changing the bar
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    let live = true;
    void fonts?.ready.then(() => { if (live) compute(); });
    fonts?.addEventListener?.('loadingdone', compute);
    return () => { live = false; ro?.disconnect(); fonts?.removeEventListener?.('loadingdone', compute); };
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
    if (d.moved) setDragX(e.clientX - barRef.current.getBoundingClientRect().left - barRef.current.clientLeft);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || !barRef.current) return;
    const i = nearest(e.clientX - barRef.current.getBoundingClientRect().left - barRef.current.clientLeft);
    setDragX(null);
    suppressClick.current = true; // the release is the choice; ignore the click that follows
    onPick(tabs[i]!.to);
  };

  // while dragging, the lens keeps one width and stays centred under the finger (inside the bar); otherwise it sits on the
  // current tab (none on pages that are not tabs)
  const DRAG_W = 64;
  const lensStyle = !geo ? null
    : dragX !== null ? { transform: `translateX(${Math.max(geo.pad, Math.min(dragX - DRAG_W / 2, geo.pad + geo.inner - DRAG_W))}px)`, width: DRAG_W }
    : active >= 0 && geo.w[active] ? { transform: `translateX(${geo.x[active]}px)`, width: geo.w[active] } : null;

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
