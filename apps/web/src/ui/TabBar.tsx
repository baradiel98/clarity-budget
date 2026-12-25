import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { lensCatchUp, lensAt } from '@clarity/data';
import { attachGlassBar, clearGlassWanted, useClearPanes, type GlassBar } from './glassBar';
import { attachLiquidGlass, CLEAR_GLASS } from './liquidGlass';

/** The slider is never narrower than this while it is moved, so it stays easy to see on short names. */
const LENS_MIN = 56;

/**
 * Phase 10I: the phone tab bar. A liquid-glass capsule (web approximation) with a lighter glass "lens" on the current
 * tab. Press and slide left or right to move the lens; letting go opens the tab under it (tapping still works).
 * Scrolling down slides the tabs away; any scroll up, the top or the end of the page, a page change or keyboard focus
 * brings them back. Phase 23: Add moved to the top bar, and Classic's solid bar never hides.
 */
export function TabBar({ path, tabs, onPick, label, glass = true, clear = false }: {
  path: string;
  tabs: { to: string; node: ReactNode }[];
  onPick: (to: string) => void;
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
  // while a finger slides: the tab under it (the slider's place goes straight to the slider, see `put`). `off` is how far from the slider the finger came down
  const [dragged, setDragged] = useState<number | null>(null);
  // the tab just chosen: the slider sets off at once, while its page is still being built
  const [picked, setPicked] = useState<number | null>(null);
  const drag = useRef<{ id: number; x0: number; x: number; off: number; since: number | null } | null>(null);
  /** When a slide ended. A mouse sends a click right after it, which must not count; one a screen reader sends later must. */
  const slidAt = useRef(-1e9);
  const active = picked ?? tabs.findIndex((t) => t.to === path || (t.to !== '/' && path.startsWith(t.to)));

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
    if (!glass) { setHidden(false); return; }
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
  }, [glass]);
  useEffect(() => { setHidden(false); setPicked(null); }, [path]);
  useEffect(() => { const back = () => setPicked(null); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);

  // The Clear style's glass, the same on every screen (owner, 2026-12-23: sliding from Home "doesnt have the same animation")
  const panes = useClearPanes();
  const [failed, setFailed] = useState(false);
  // A phone short of memory takes the drawing away: the bar is the stylesheet's own meanwhile, then it is drawn anew. Each try
  // waits longer, and after five in a row it is left alone.
  const tries = useRef({ n: 0, since: 0 });
  useEffect(() => {
    if (!failed) return;
    const t = tries.current;
    if (performance.now() - t.since > 60_000) t.n = 0;
    if (t.n >= 5) return;
    let timer = 0;
    const again = () => { clearTimeout(timer); if (!document.hidden) timer = window.setTimeout(() => { t.n++; t.since = performance.now(); setFailed(false); }, 400 * 2 ** t.n); };
    again();
    document.addEventListener('visibilitychange', again);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', again); };
  }, [failed]);
  const glassRef = useRef<HTMLCanvasElement>(null);
  const drawn = glass && clear && panes && !failed && clearGlassWanted();
  const drawing = useRef<GlassBar | null>(null);
  const aimed = useRef<[{ x: number; w: number } | null, boolean]>([null, false]);
  useEffect(() => {
    if (!drawn || !barRef.current || !glassRef.current) return;
    const bar = drawing.current = attachGlassBar(barRef.current, glassRef.current, () => setFailed(true));
    bar.aim(...aimed.current);
    return () => { drawing.current = null; bar.stop(); };
  }, [drawn]);

  const lensRef = useRef<HTMLElement>(null);
  /** Puts the slider somewhere without React: rendering the bar again at every move of a finger made it lag. */
  // Phase 19g fix: the stylesheet enlarges the lens with `scale`, which applies after the slide and would scale the slide
  // distance too (the bubble drifted ~46 px right at 1.28). The origin is set to the lens's own centre after the slide, so
  // scaling grows it in place.
  const put = (place: { x: number; w: number } | null, held: boolean) => {
    aimed.current = [place, held];
    drawing.current?.aim(place, held);
    if (!place || !lensRef.current) return;
    Object.assign(lensRef.current.style, { transform: `translateX(${place.x}px)`, transformOrigin: `${place.x + place.w / 2}px 50%`, width: `${place.w}px` });
  };

  // Phase 16c: rim refraction on the bar (Chromium only; elsewhere the stylesheet's glass stays as is)
  useEffect(() => (glass && !drawn && barRef.current ? attachLiquidGlass(barRef.current, clear ? CLEAR_GLASS : {}) : undefined), [glass, clear, drawn]);

  // Phase 33 (owner: "the bottom bar slider seems buggy when we move it around"): the slider stays under the finger, as wide
  // as the tab it passes. A finger that comes down elsewhere does not pull it over in one jump: the distance eases away.
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  /** A finger's place from the bar's inner left side, in the bar's own px: it swells a little while it is touched. */
  const inBar = (clientX: number) => { const bar = barRef.current!, r = bar.getBoundingClientRect(); return (clientX - r.left) / (r.width / bar.offsetWidth || 1) - bar.clientLeft; };
  const follow = () => {
    cancelAnimationFrame(raf.current);
    const d = drag.current, g = geoRef.current;
    if (!d || d.since === null || !g || !barRef.current) return;
    const left = lensCatchUp(performance.now() - d.since), at = inBar(d.x);
    setDragged(nearest(at)); // React does nothing while this stays the same tab
    put(lensAt(at + d.off * left, g.x.map((x, i) => ({ x, w: g.w[i]! })), LENS_MIN), true);
    // until the slider has caught up and the bar has finished swelling: both move it under a finger that rests
    if (performance.now() - d.since < 420) raf.current = requestAnimationFrame(follow);
  };
  const onDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    slidAt.current = -1e9; // a slide by touch is not followed by a click: this press is a new one and counts
    drawing.current?.press(true);
    drag.current = { id: e.pointerId, x0: e.clientX, x: e.clientX, off: 0, since: null };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !barRef.current) return;
    d.x = e.clientX;
    if (d.since === null) {
      if (Math.abs(e.clientX - d.x0) <= 8) return;
      d.since = performance.now();
      const g = geoRef.current;
      if (g && active >= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) d.off = g.x[active]! + g.w[active]! / 2 - inBar(e.clientX);
      barRef.current.setPointerCapture(e.pointerId);
    }
    follow(); // at once: waiting for the next frame left it a step behind the finger
  };
  const stop = (away = false) => { drawing.current?.press(false, away); drag.current = null; cancelAnimationFrame(raf.current); setDragged(null); };
  // a mouse that leaves the bar in one leap is let go outside it: the bar never hears of that itself
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => {
    const end = (e: PointerEvent) => { if (drag.current?.id === e.pointerId) stopRef.current(true); };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, []);
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const slid = d.since !== null && !!barRef.current;
    const i = slid ? nearest(inBar(e.clientX)) : -1;
    stop();
    if (!slid) return;
    slidAt.current = e.timeStamp; // the release is the choice
    pick(i);
  };
  const pick = (i: number) => {
    const { to } = tabs[i]!;
    onPick(to);
    if (window.location.pathname === to) setPicked(to === path ? null : i); // not when the page asked to stay (unsaved words)
  };
  /** A tap or Enter on a tab: chosen here, so that the slider need not wait for the page. Clicks that open a new window stay the link's. */
  const onTab = (e: React.MouseEvent) => {
    if (e.detail > 0 && e.timeStamp - slidAt.current < 100) { slidAt.current = -1e9; e.preventDefault(); e.stopPropagation(); return; }
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const i = [...barRef.current!.querySelectorAll('.tab')].findIndex((t) => t.contains(e.target as Node));
    if (i < 0) return;
    e.preventDefault(); e.stopPropagation();
    pick(i);
  };

  // Phase 19g: while dragging, the tab under the finger is marked so the Clear style can magnify it under the bubble
  const under = dragged ?? -1;
  useEffect(() => {
    barRef.current?.querySelectorAll<HTMLElement>('.tab').forEach((t, i) => t.toggleAttribute('data-under-lens', i === under));
  }, [under]);

  // while dragging, the lens is where `follow` put it; otherwise it sits on the current tab (none on pages that are not tabs)
  const home = geo && active >= 0 && geo.w[active] ? { x: geo.x[active]!, w: geo.w[active]! } : null;
  useLayoutEffect(() => { if (dragged === null) put(home, false); });

  return (
    <nav ref={navRef} className={`tabnav ${hidden ? 'tabs-hidden' : ''}`} aria-label={label} onFocus={() => setHidden(false)}>
      <div
        ref={barRef}
        className={`tabbar ${dragged !== null ? 'dragging' : ''}`}
        data-crisp={drawn ? '' : undefined}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={(e) => { if (drag.current?.id === e.pointerId) stop(true); }}
        onDragStart={(e) => e.preventDefault()} // links would otherwise start a native drag and cancel the pointer
        onClickCapture={onTab}
      >
        {drawn && <canvas ref={glassRef} className="glass-bar" aria-hidden />}
        {(home || dragged !== null) && <i ref={lensRef} className="tab-lens" aria-hidden />}
        {tabs.map((t) => <span key={t.to} style={{ display: 'contents' }}>{t.node}</span>)}
      </div>
    </nav>
  );
}
