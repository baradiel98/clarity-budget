import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { attachLiquidGlass, CLEAR_GLASS } from './liquidGlass';

/**
 * Phase 10I: the phone tab bar. A liquid-glass capsule (web approximation) with a lighter glass "lens" on the current
 * tab. Press and slide left or right to move the lens; letting go opens the tab under it (tapping still works).
 * Scrolling down slides the tabs away; any scroll up, the top or the end of the page, a page change or keyboard focus
 * brings them back. The add button (`after`) never hides.
 */
export function TabBar({ path, tabs, onPick, after, label, glass = true, clear = false }: {
  path: string;
  tabs: { to: string; node: ReactNode }[];
  onPick: (to: string) => void;
  after: ReactNode;
  label: string;
  /** Phase 19d: false for Classic bars (solid, no refraction) */
  glass?: boolean;
  /** Phase 19f: the Clear bar style bends the page more strongly at the rims */
  clear?: boolean;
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

  // Widths (Phase 18c, owner: "I want the name to always appear, on all of them", then "some words are out of the
  // bubble"): every tab shows its icon with its whole name under it. Each tab gets its name's width plus some side space
  // (at least 44 px) and an equal share of what is left. The current tab always gets ≥ 12 px either side, so its name
  // stays clear of the lens's rounded ends; the other tabs' side space shrinks first (8 → 2 px) on narrow screens. A
  // name is never cut or hidden.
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
      const lw = tabs.map((t) => { const l = t.querySelector<HTMLElement>('.tab-label'); return l ? Math.ceil(l.scrollWidth) + 1 : 24; });
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
      let w: number[] | null = null;
      search: for (const cur of [14, 12]) {
        for (const side of [8, 6, 4, 2]) {
          const b = lw.map((v, i) => Math.max(44, v + 2 * (i === active ? cur : side)));
          const slack = inner - sum(b);
          if (slack >= 0) { w = b.map((v) => v + slack / n); break search; }
        }
      }
      // narrower than any phone we know of: the names still fit whole; the tabs share what is left
      w ??= lw.map((v) => v + (inner - sum(lw)) / n);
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
    if (!glass) return;
    const cleanups = [barRef.current, navRef.current?.querySelector<HTMLElement>('.tab-add')]
      .filter((e): e is HTMLElement => !!e)
      .map((e) => attachLiquidGlass(e, clear ? CLEAR_GLASS : {}));
    return () => cleanups.forEach((c) => c());
  }, [glass, clear]);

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

  // Phase 19g: while dragging, the tab under the finger is marked so the Clear style can magnify it under the bubble
  const under = dragX !== null && geo ? nearest(dragX) : -1;
  useEffect(() => {
    barRef.current?.querySelectorAll<HTMLElement>('.tab').forEach((t, i) => t.toggleAttribute('data-under-lens', i === under));
  }, [under]);

  // while dragging, the lens keeps one width and stays centred under the finger (inside the bar); otherwise it sits on the
  // current tab (none on pages that are not tabs)
  // Phase 19g fix: the stylesheet enlarges the lens with `scale`, which applies after the slide and would scale the slide
  // distance too (the bubble drifted ~46 px right at 1.28). The origin is set to the lens's own centre after the slide, so
  // scaling grows it in place.
  const DRAG_W = 64;
  const place = (x: number, w: number) => ({ transform: `translateX(${x}px)`, transformOrigin: `${x + w / 2}px 50%`, width: w });
  const lensStyle = !geo ? null
    : dragX !== null ? place(Math.max(geo.pad, Math.min(dragX - DRAG_W / 2, geo.pad + geo.inner - DRAG_W)), DRAG_W)
    : active >= 0 && geo.w[active] ? place(geo.x[active]!, geo.w[active]!) : null;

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
