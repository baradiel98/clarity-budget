import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMedia } from '../lib/media';
import { attachLensGlass } from './lensGlass';

const SOLID = '(prefers-contrast: more), (prefers-reduced-transparency: reduce), (forced-colors: active)';

/** Phase 38: the glass over a highlight that slides between options (lensGlass.ts); the last child of the control. */
export function LensGlass({ items, lens, chosen }: { items: string; lens: string; chosen: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current?.parentElement ? attachLensGlass(ref.current.parentElement, ref.current, { items, lens, chosen }) : undefined), [items, lens, chosen]);
  return <canvas ref={ref} className="lens-glass" aria-hidden />;
}

/**
 * Phase 38: the Liquid Glass kit's real glass as the face of a main button; its first child. Tinted glass, which draws
 * no picture of the page. It loads after the page; until then, and without WebGL2, the button keeps its stylesheet look.
 */
const KIT_RULES = 'liquid-glass';
/**
 * The kit adds its rules in a <style> element, which the content security policy refuses. React adds none where one of that
 * name is there, so a plain element of the name (of MathML, so not a stylesheet: it holds and styles nothing) stands in for it; the
 * rules Clarity needs are in styles/liquid.css.
 */
function standIn() {
  if (document.head.querySelector(`style[data-href~="${KIT_RULES}"]`)) return;
  const el = document.createElementNS('http://www.w3.org/1998/Math/MathML', 'style');
  el.setAttribute('data-href', KIT_RULES);
  el.setAttribute('data-precedence', 'default');
  document.head.append(el);
}
const Layer = lazy(() => import('@/components/liquid-glass/glass-layer').then((m) => { standIn(); return { default: m.GlassLayer }; }));
/** The glass is only a face: if it fails, or can't be fetched, the button stays as its stylesheet has it. */
class OnlyAFace extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? null : this.props.children; }
}
/**
 * Starting the kit's glass costs one long frame: about 3 s, frozen, where the browser draws WebGL without a graphics chip
 * (measured). So it is never started there, and elsewhere only once the page has arrived and the browser is idle. At rest it
 * draws nothing. Not used on the lock screen: typing a passphrase must not stutter.
 */
const ARRIVED = 900;
let warm = false;
/** The kit reads a button's colour again when light turns dark, but it doesn't know Clarity's six looks: tell it (its own `glass-measure` event). */
function followLook() {
  new MutationObserver(() => document.querySelectorAll('[data-glass-ready]').forEach((b) => b.dispatchEvent(new Event('glass-measure'))))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'data-dark-style'] });
}
let chip: boolean | undefined;
function hasGraphicsChip(): boolean {
  if (chip !== undefined) return chip;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    chip = !!gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name); // not every browser says it is slow
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { chip = false; }
  return chip;
}
export function GlassFace() {
  const solid = useMedia(SOLID);
  const [show, setShow] = useState(warm);
  useEffect(() => {
    if (show || solid || chip === false) return;
    let idle = 0;
    const open = () => { if (!hasGraphicsChip()) return; if (!warm) followLook(); warm = true; setShow(true); };
    const t = setTimeout(() => { if (window.requestIdleCallback) idle = window.requestIdleCallback(open, { timeout: 2000 }); else open(); }, ARRIVED);
    return () => { clearTimeout(t); if (idle) window.cancelIdleCallback(idle); };
  }, [show, solid]);
  return solid || !show ? null : <OnlyAFace><Suspense fallback={null}><Layer material="tinted" pull={false} /></Suspense></OnlyAFace>;
}
