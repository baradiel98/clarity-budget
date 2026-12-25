import { useCallback, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { animate, cancelFrame, frame, motionValue, springValue, type AnimationPlaybackControls } from 'motion/react';
import { NAV_ICONS, NAV_ICON_LINE, NAV_ICON_SOFT, type NavIconName } from '@clarity/design-system';
import { NavIcon } from '../../src/ui/NavIcon';
import { HEIGHT, HOLD_MS, INSET, MOVE_PX, PILL, SIDE, SPRINGS, TAB, ZOOM, barWidth, centreOf, keyTo, lensHalf, nearestTab, stretchFor, within } from './feel';
import { ROOM, drawLens, type Backdrop, type LensDrawing } from './lens';
import './glass.css';

export interface GlassTab { id: string; label: string; icon: NavIconName }

const useQuery = (query: string): boolean => useSyncExternalStore(
  (tell) => { const q = matchMedia(query); q.addEventListener('change', tell); return () => q.removeEventListener('change', tell); },
  () => matchMedia(query).matches,
);

/** The tabs' icons and names in the selected colour, as they stand in the bar, for the lens to enlarge and bend. */
function paintNames(bar: HTMLElement, tabs: GlassTab[]): HTMLCanvasElement {
  const scale = Math.min(3, Math.max(2, devicePixelRatio || 1)) * ZOOM, canvas = document.createElement('canvas'), to = canvas.getContext('2d')!;
  canvas.width = Math.round(barWidth(tabs.length) * scale); canvas.height = Math.round(HEIGHT * scale);
  const box = bar.getBoundingClientRect(), row = bar.querySelector<HTMLElement>('.gtb-lit')!, colour = getComputedStyle(row).color;
  // measured on the white row, which never moves
  bar.querySelectorAll<HTMLElement>('.gtb-tab').forEach((tab, i) => {
    const icon = tab.querySelector('svg')!.getBoundingClientRect(), label = tab.querySelector<HTMLElement>('.gtb-name')!, r = label.getBoundingClientRect(), css = getComputedStyle(label);
    to.setTransform(scale * icon.width / 24, 0, 0, scale * icon.height / 24, (icon.left - box.left) * scale, (icon.top - box.top) * scale);
    to.lineCap = to.lineJoin = 'round'; to.lineWidth = NAV_ICON_LINE; to.strokeStyle = to.fillStyle = colour;
    for (const s of NAV_ICONS[tabs[i]!.icon]) {
      if (s.soft) { to.globalAlpha = NAV_ICON_SOFT; to.fill(new Path2D(s.d)); to.globalAlpha = 1; } else to.stroke(new Path2D(s.d));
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
 * A floating glass tab bar. Tap: the dark pill slides over. Press and hold: the pill rises into a clear lens that enlarges
 * and bends what is under it, follows the finger, and sinks onto the nearest tab when let go.
 *
 * `backdrop` says what is behind the bar; without it, without WebGL2, or with less transparency asked for, nothing bends:
 * the pill then only grows. With less motion asked for it does not grow either.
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
    const x = m.x.get(), lift = m.lift.get(), speed = m.x.getVelocity(), lens = drawing.current;
    m.want.set(lift > 0.05 ? stretchFor(speed) : 0);
    const size = lensHalf(lift, m.stretch.get()), left = x - PILL.w / 2, up = Math.max(0, Math.min(1, lift));
    // without the lens the pill itself grows, and with it what it shows
    const grow = lens ? '' : ` scale(${1 + 0.24 * lift})`;
    pill.current.style.transform = `translateX(${left}px)${grow}`;
    under.current.style.transform = `translateX(${left}px)${grow}`;
    under.current.style.opacity = lens ? String(1 - up) : '1';
    // and it is solid then, or the white names under it would show beside the larger coloured ones
    pill.current.style.backgroundColor = lens ? '' : `rgb(24 34 44 / ${Math.min(1, up * 3)})`;
    lit.current.style.transform = `translateX(${-left}px)`;
    // the white copy of a tab is away while the pill covers all of it, so no white shows round the coloured one
    bar.current.querySelectorAll<HTMLElement>('.gtb-face').forEach((face, i) => { face.style.opacity = Math.abs(centreOf(i) - x) < 9 ? '0' : '1'; });
    if (!lens) return;
    const { left: bx, top: by } = place.current, area = { left: bx - ROOM, top: by - ROOM, width: barWidth(n) + 2 * ROOM, height: HEIGHT + 2 * ROOM };
    lens.draw(lift > 0.004 ? { x, halfW: size.w, halfH: size.h, lift } : null, lift > 0.004 ? behind.current?.(area) ?? null : null, place.current);
    // while it is up it keeps drawing: the page behind may scroll, and the drop comes to rest after the finger does
    if (lift > 0.004) frame.render(paint);
  }, [m, n]);

  useLayoutEffect(() => {
    const again = () => frame.render(paint), offs = [m.x, m.lift, m.stretch].map((v) => v.on('change', again));
    paint();
    return () => { offs.forEach((off) => off()); cancelFrame(paint); };
  }, [m, paint]);

  // the lens's own canvas: made anew each time, since a context that was given back cannot be asked for again
  const bends = !!backdrop && !solid && !still;
  useEffect(() => {
    if (!bends || !glass.current || !bar.current) return;
    const holder = glass.current, host = bar.current, canvas = document.createElement('canvas');
    let live = true;
    holder.append(canvas);
    const lens = drawLens(canvas, n, () => { drawing.current = null; canvas.remove(); paint(); });
    if (!lens) { canvas.remove(); return; }
    const settle = () => {
      if (!live) return;
      const r = host.getBoundingClientRect();
      place.current = { left: r.left, top: r.top };
      lens.names(paintNames(host, tabs));
    };
    settle();
    // Drawn once, too faint to see: the first press must not wait for the picture behind or for the shader.
    const early = () => {
      const { left, top } = place.current, back = behind.current?.({ left: left - ROOM, top: top - ROOM, width: barWidth(n) + 2 * ROOM, height: HEIGHT + 2 * ROOM }) ?? null;
      lens.draw({ x: centreOf(0), halfW: PILL.w / 2, halfH: PILL.h / 2, lift: 0.005 }, back, place.current);
      lens.draw(null, back, place.current);
    };
    early();
    void document.fonts.ready.then(settle);
    window.addEventListener('resize', settle);
    drawing.current = lens;
    paint();
    return () => { live = false; drawing.current = null; window.removeEventListener('resize', settle); lens.stop(); canvas.remove(); };
  }, [bends, n, tabs, paint, backdrop]);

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

  const follow = () => { const p = m.press; if (p?.held) m.x.set(within(p.x + m.offset.get(), n)); };
  const raise = () => {
    const p = m.press;
    if (!p || p.held || still) return;
    p.held = true; clearTimeout(p.timer);
    m.moving?.stop(); m.moving = null; m.goal = null;
    const r = bar.current!.getBoundingClientRect(); place.current = { left: r.left, top: r.top };
    // It stays as far from the finger as the pressed tab's middle is, so it moves exactly as the finger does.
    // Coming from another tab, only that distance is eased away: the finger is never waited for.
    m.offset.jump(m.x.get() - p.x);
    animate(m.offset, centreOf(p.tab) - p.x0, { ...SPRINGS.reach, velocity: 0, onUpdate: follow });
    animate(m.lift, 1, SPRINGS.rise);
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
    const to = !kept ? at : p.held ? nearestTab(m.x.get(), n) : inside ? nearestTab(p.x, n) : at;
    if (p.held) { m.skipClick = true; animate(m.lift, 0, SPRINGS.sink); }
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
  useEffect(() => () => { clearTimeout(m.press?.timer); m.press = null; }, [m]);

  const size = { '--gtb-w': `${barWidth(n)}px`, '--gtb-h': `${HEIGHT}px`, '--gtb-tab': `${TAB}px`, '--gtb-side': `${SIDE}px`, '--gtb-in': `${INSET}px`, '--gtb-pill': `${PILL.w}px`, '--gtb-room': `${ROOM}px` } as CSSProperties;
  const face = (t: GlassTab) => <><NavIcon name={t.icon} size={23} /><span className="gtb-name">{t.label}</span></>;
  return (
    <div ref={bar} className="gtb" style={size} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)} onContextMenu={(e) => e.preventDefault()}>
      <div className="gtb-glass" aria-hidden />
      <div ref={under} className="gtb-pill" aria-hidden />
      <div ref={list} role="tablist" aria-label={label} className="gtb-row" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button key={t.id} type="button" role="tab" id={`${id}${t.id}`} aria-selected={i === at} aria-controls={panelId} tabIndex={i === at ? 0 : -1} className="gtb-tab"
            onClick={() => { if (m.skipClick) { m.skipClick = false; return; } pick(i); }}>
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
  return { x: motionValue(x), lift: motionValue(0), offset: motionValue(0), want, stretch: springValue(want, SPRINGS.stretch), goal: x as number | null, moving: null as AnimationPlaybackControls | null, press: null as Press | null, skipClick: false };
}
