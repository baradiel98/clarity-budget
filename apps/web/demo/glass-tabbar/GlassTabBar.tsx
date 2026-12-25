import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { animate, cancelFrame, frame, motionValue, springValue, type AnimationPlaybackControls } from 'motion/react';
import { FAR_MS, FAR_PX, HEIGHT, HOLD_MS, HOP_MS, INSET, MOVE_PX, PILL, SIDE, SPRINGS, TAB, ZOOM, barWidth, centreOf, keyTo, lensHalf, nearestTab, stretchFor, swollen, unswollen, within } from './feel';
import { ROOM, dots, drawLens, type Backdrop, type LensDrawing } from './lens';
import './glass.css';

/** `icon`: an svg made of paths, in a 24 by 24 box. */
export interface GlassTab { id: string; label: string; icon: ReactNode }

const useQuery = (query: string): boolean => useSyncExternalStore(
  (tell) => { const q = matchMedia(query); q.addEventListener('change', tell); return () => q.removeEventListener('change', tell); },
  () => matchMedia(query).matches,
);

/** The tabs' icons and names as they stand in the bar, for the glass to show, enlarge and bend. */
function paintNames(bar: HTMLElement, tabs: GlassTab[]): HTMLCanvasElement {
  const scale = dots() * ZOOM, canvas = document.createElement('canvas'), to = canvas.getContext('2d')!;
  canvas.width = Math.round(barWidth(tabs.length) * scale); canvas.height = Math.round(HEIGHT * scale);
  const box = bar.getBoundingClientRect();
  // measured on the white row, which never moves
  bar.querySelectorAll<HTMLElement>('.gtb-tab').forEach((tab, i) => {
    const icon = tab.querySelector('svg')!.getBoundingClientRect(), label = tab.querySelector<HTMLElement>('.gtb-name')!, r = label.getBoundingClientRect(), css = getComputedStyle(label);
    to.setTransform(scale * icon.width / 24, 0, 0, scale * icon.height / 24, (icon.left - box.left) * scale, (icon.top - box.top) * scale);
    to.lineCap = to.lineJoin = 'round';
    for (const path of tab.querySelectorAll('path')) {
      const look = getComputedStyle(path), shape = new Path2D(path.getAttribute('d')!);
      if (look.fill !== 'none') to.fill(shape, look.fillRule as CanvasFillRule);
      if (look.stroke !== 'none') { to.lineWidth = parseFloat(look.strokeWidth); to.stroke(shape); }
    }
    to.setTransform(scale, 0, 0, scale, 0, 0);
    to.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; to.textAlign = 'center';
    if ('letterSpacing' in to) to.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    const m = to.measureText(tabs[i]!.label), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
    to.fillText(tabs[i]!.label, r.left - box.left + r.width / 2, r.top - box.top + (r.height - up - down) / 2 + up);
  });
  return canvas;
}

/**
 * A floating glass tab bar. Tap: the dark pill rises into a clear lens that enlarges and bends what is under it, travels to
 * the tab and sinks there. Press and hold: the lens stays up, follows the finger, and sinks onto the nearest tab when let go.
 * The keyboard and screen readers only slide the pill.
 *
 * `backdrop` says what is behind the bar; without it, without WebGL2, or with less transparency asked for, the bar is frosted
 * instead of clear, and the pill only grows. With less motion asked for nothing rises.
 */
export function GlassTabBar({ tabs, value, onChange, label, panelId, backdrop }: {
  tabs: GlassTab[]; value: string; onChange: (id: string) => void; label: string; panelId?: string;
  backdrop?: (area: { left: number; top: number; width: number; height: number }) => Backdrop | null;
}) {
  const id = useId(), bar = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), pill = useRef<HTMLDivElement>(null), lit = useRef<HTMLDivElement>(null), under = useRef<HTMLDivElement>(null), glass = useRef<HTMLDivElement>(null);
  const still = useQuery('(prefers-reduced-motion: reduce)'), solid = useQuery('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const at = Math.max(0, tabs.findIndex((t) => t.id === value)), n = tabs.length;

  // The motion lives outside React: nothing renders while a finger moves.
  const move = useRef<ReturnType<typeof makeMove> | null>(null);
  const m = (move.current ??= makeMove(centreOf(at)));
  const drawing = useRef<LensDrawing | null>(null), behind = useRef(backdrop), place = useRef({ left: 0, top: 0 });
  behind.current = backdrop;

  const paint = useCallback(() => {
    if (!pill.current || !lit.current || !under.current || !bar.current) return;
    const x = m.x.get(), lift = m.lift.get(), glassy = drawing.current;
    m.want.set(lift > 0.05 ? stretchFor(m.x.getVelocity()) : 0);
    const size = lensHalf(lift, m.stretch.get()), left = swollen(x, glassy ? lift : 0, n) - PILL.w / 2;
    pill.current.style.transform = under.current.style.transform = `translateX(${left}px)`;
    const { left: bx, top: by } = place.current, back = glassy && (behind.current?.({ left: bx - ROOM.x, top: by - ROOM.y, width: barWidth(n) + 2 * ROOM.x, height: HEIGHT + 2 * ROOM.y }) ?? null);
    // until there is something to see through it, the bar stays frosted and looks again a little later
    bar.current.toggleAttribute('data-drawn', !!back);
    if (glassy && !back) { clearTimeout(m.look); m.look = window.setTimeout(() => frame.render(paint), 100); }
    if (glassy && back) {
      bar.current.querySelectorAll<HTMLElement>('.gtb-face').forEach((face) => { face.style.opacity = ''; });
      glassy.draw({ x, halfW: size.w, halfH: size.h, lift }, back, place.current);
    } else {
      // Without the drawing the pill itself grows, with what it shows. It is solid then, or the white names under it would show beside the larger coloured ones.
      const up = Math.max(0, Math.min(1, lift));
      pill.current.style.transform = under.current.style.transform = `translateX(${left}px) scale(${1 + 0.24 * lift})`;
      pill.current.style.backgroundColor = `rgb(24 34 44 / ${Math.min(1, up * 3)})`;
      lit.current.style.transform = `translateX(${PILL.w / 2 - x}px)`;
      // the white copy of a tab is away while the pill covers all of it, so no white shows round the coloured one
      bar.current.querySelectorAll<HTMLElement>('.gtb-face').forEach((face, i) => { face.style.opacity = Math.abs(centreOf(i) - x) < 9 ? '0' : '1'; });
    }
    // while it is up it keeps drawing: the page behind may move, and the drop comes to rest after the finger does
    if (lift > 0.004) frame.render(paint);
  }, [m, n]);

  useLayoutEffect(() => {
    const again = () => frame.render(paint), offs = [m.x, m.lift, m.stretch].map((v) => v.on('change', again));
    paint();
    return () => { offs.forEach((off) => off()); cancelFrame(paint); };
  }, [m, paint]);

  // the glass's own canvas: made anew each time, since a context that was given back cannot be asked for again
  const bends = !!backdrop && !solid, [made, remake] = useState(0);
  useLayoutEffect(() => { // before the page is shown, so that the bar is never seen plain first
    if (!bends || !glass.current || !bar.current) return;
    const holder = glass.current, host = bar.current, canvas = document.createElement('canvas');
    const scale = dots(), born = performance.now();
    let live = true;
    holder.append(canvas);
    const lens = drawLens(canvas, n, () => {
      drawing.current = null; canvas.remove(); paint();
      // A phone takes the drawing away from a page that was in the background. A new one is made once the page is looked at
      // again, unless it was taken at once: then the frosted bar stays.
      const again = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', again); if (live) remake((k) => k + 1); };
      if (performance.now() - born < 1000) return;
      document.addEventListener('visibilitychange', again); again();
    });
    if (!lens) { canvas.remove(); return; }
    const where = () => { const r = host.getBoundingClientRect(); place.current = { left: r.left, top: r.top }; };
    const settle = () => {
      if (!live || !host.isConnected) return; // React takes the bar away before it says so here
      if (dots() !== scale) { remake((k) => k + 1); return; } // zoomed, or moved to another screen
      where();
      lens.names(paintNames(host, tabs));
      frame.render(paint);
    };
    drawing.current = lens;
    settle(); paint();
    void document.fonts.ready.then(settle);
    // the page moves behind the glass, and a phone's own bars move the glass
    const moved = () => { where(); frame.render(paint); };
    window.addEventListener('resize', settle); window.addEventListener('scroll', moved, { passive: true });
    return () => { live = false; drawing.current = null; window.removeEventListener('resize', settle); window.removeEventListener('scroll', moved); lens.stop(); canvas.remove(); };
  }, [bends, made, n, tabs, paint, backdrop]);

  /** Sends the pill to a tab, from wherever it is and at the speed it has. */
  const goTo = useCallback((tab: number) => {
    const to = centreOf(tab);
    if (m.goal === to && m.moving) return;
    m.goal = to;
    if (still) { m.x.jump(to); pill.current?.animate({ opacity: [0, 1] }, 140); under.current?.animate({ opacity: [0, 1] }, 140); return; }
    m.moving = animate(m.x, to, { ...SPRINGS.slide, velocity: m.x.getVelocity(), onComplete: () => { m.moving = null; } });
  }, [m, still]);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (!m.press?.held) goTo(at); }, [at, goTo, m]);

  // the bar swells under the finger, which is allowed for: the lens stays with the finger, not with the bar
  const swell = () => (drawing.current ? m.lift.get() : 0);
  const follow = () => { const p = m.press; if (p?.held) m.x.set(within(unswollen(p.x, swell(), n) + m.offset.get(), n)); };
  const full = () => (drawing.current ? 1 : 0);
  /** From the finger to the lens's middle, once it is there. */
  const aim = (p: Press) => centreOf(p.tab) - unswollen(p.x0, full(), n);
  const raise = () => {
    const p = m.press;
    if (!p || p.held || still) return;
    p.held = true; clearTimeout(p.timer); clearTimeout(m.hop);
    m.moving?.stop(); m.moving = null; m.goal = null;
    const r = bar.current!.getBoundingClientRect(); place.current = { left: r.left, top: r.top };
    // It stays as far from the finger as the pressed tab's middle is, so it moves exactly as the finger does.
    // Coming from another tab, only that distance is eased away: the finger is never waited for.
    m.offset.jump(m.x.get() - unswollen(p.x, swell(), n));
    animate(m.offset, aim(p), { ...SPRINGS.reach, velocity: 0, onUpdate: follow });
    animate(m.lift, 1, { ...SPRINGS.rise, onUpdate: follow });
  };
  const sink = (after: number) => {
    clearTimeout(m.hop);
    if (after) m.hop = window.setTimeout(() => animate(m.lift, 0, SPRINGS.sink), after); else animate(m.lift, 0, SPRINGS.sink);
  };
  const inBar = (e: PointerEvent) => e.clientX - bar.current!.getBoundingClientRect().left;
  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || m.press) return;
    m.skipClick = false;
    const x = inBar(e);
    bar.current!.setPointerCapture(e.pointerId);
    m.press = { id: e.pointerId, x0: x, x, tab: nearestTab(x, n), held: false, timer: window.setTimeout(raise, m.lift.get() > 0.1 ? 0 : HOLD_MS) };
  };
  const onMove = (e: PointerEvent) => {
    const p = m.press;
    if (!p || p.id !== e.pointerId) return;
    p.x = inBar(e);
    if (!p.held && Math.abs(p.x - p.x0) > MOVE_PX) raise();
    follow();
  };
  const end = (e: PointerEvent, kept: boolean) => {
    const p = m.press;
    if (!p || p.id !== e.pointerId) return;
    clearTimeout(p.timer);
    m.press = null; m.offset.stop();
    const r = bar.current!.getBoundingClientRect(), inside = e.clientY > r.top - 24 && e.clientY < r.bottom + 24;
    // Where the lens is going counts, not where it is: after a short press it is still on its way from the tab before.
    const to = !kept ? at : p.held ? nearestTab(unswollen(p.x, full(), n) + aim(p), n) : inside ? nearestTab(p.x, n) : at;
    // A tap raises the lens too: it swells, travels as glass and sinks as it arrives. On the chosen tab it does so in its place.
    if (p.held) { m.skipClick = true; sink(Math.abs(centreOf(to) - m.x.get()) > FAR_PX ? FAR_MS : 0); }
    else if (kept && inside && !still) { animate(m.lift, 1, SPRINGS.rise); sink(HOP_MS); }
    goTo(to);
    if (to !== at) onChange(tabs[to]!.id);
  };
  const pick = (tab: number) => { if (tab !== at) onChange(tabs[tab]!.id); };
  const onKey = (e: KeyboardEvent) => {
    const to = keyTo(e.key, at, n);
    if (to === null) return;
    e.preventDefault();
    pick(to);
    list.current?.querySelectorAll<HTMLElement>('[role=tab]')[to]?.focus();
  };
  useEffect(() => () => { clearTimeout(m.press?.timer); clearTimeout(m.look); clearTimeout(m.hop); m.press = null; }, [m]);

  const size = { '--gtb-w': `${barWidth(n)}px`, '--gtb-h': `${HEIGHT}px`, '--gtb-tab': `${TAB}px`, '--gtb-side': `${SIDE}px`, '--gtb-in': `${INSET}px`, '--gtb-pill': `${PILL.w}px`, '--gtb-room-x': `${ROOM.x}px`, '--gtb-room-y': `${ROOM.y}px` } as CSSProperties;
  const face = (t: GlassTab) => <>{t.icon}<span className="gtb-name">{t.label}</span></>;
  return (
    <div ref={bar} className="gtb" style={size} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)} onLostPointerCapture={(e) => end(e, false)} onContextMenu={(e) => e.preventDefault()}>
      <div className="gtb-glass" aria-hidden />
      <div ref={under} className="gtb-pill" aria-hidden />
      <div ref={list} role="tablist" aria-label={label} className="gtb-row" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button key={t.id} type="button" role="tab" id={`${id}${t.id}`} aria-selected={i === at} aria-controls={panelId} tabIndex={i === at ? 0 : -1} className="gtb-tab"
            onClick={(e) => { if (e.detail === 0 || !m.skipClick) pick(i); }}>
            <span className="gtb-face">{face(t)}</span>
          </button>
        ))}
      </div>
      <div ref={pill} className="gtb-window" aria-hidden>
        <div ref={lit} className="gtb-row gtb-lit">{tabs.map((t) => <span key={t.id} className="gtb-face-lit">{face(t)}</span>)}</div>
      </div>
      <div ref={glass} className="gtb-lens" aria-hidden />
    </div>
  );
}

interface Press { id: number; x0: number; x: number; tab: number; held: boolean; timer: number }
/** Where the pill is, how far it has risen, how much it is stretched, and how far it is from the finger. */
function makeMove(x: number) {
  const want = motionValue(0);
  return { x: motionValue(x), lift: motionValue(0), offset: motionValue(0), want, stretch: springValue(want, SPRINGS.stretch), look: 0, hop: 0, goal: x as number | null, moving: null as AnimationPlaybackControls | null, press: null as Press | null, /** the click that follows a drag chooses nothing; one from the keyboard or a screen reader does */ skipClick: false };
}
