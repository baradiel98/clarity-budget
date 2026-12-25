/**
 * The phone's bottom bar in the Clear bar style, on every screen: made after the owner's recording of iOS's own glass bar
 * (2026-12-23, "make it like that").
 *
 * - At rest: a frosted capsule, the page soft behind it, and a flat tinted pill on the current tab. The frost is the
 *   stylesheet's (`backdrop-filter`), so scrolling costs the bar next to nothing.
 * - A finger on it: the whole bar swells a little and the pill becomes a clear lens, taller than the bar. It enlarges the
 *   icon and name under it, shows them by day in the look's own accent (by night they stay white: owner), and bends everything at its rim, where the names stretch and
 *   split into colours. On the move it is lower and wider; let go, it sinks back into the pill. A tap shows it too: it is up
 *   until it has arrived (owner, 2026-12-25, after the glass tab bar demo).
 * - What a stylesheet cannot do outside Chromium is drawn on one small WebGL2 canvas under the tabs: the page bent in the bar's
 *   rim, the pill and the lens. For that the page behind is made again from its own shapes (Daybreak's sky, the panes, the
 *   liquid with its waves) and, while it stands still, its words.
 * - It redraws at every frame only while something moves, otherwise a few times a second (the sky drifts), and not at all with
 *   Reduce Motion, with the page in the background or the bar away. Reduce Motion: no lens and no swelling, the pill is just there.
 * - Without WebGL2, or with reduced transparency, more contrast or forced colours, the bar stays as the stylesheet has it.
 */
import { useSyncExternalStore } from 'react';

const SOLID = '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';
/** How far outside the bar the picture reaches (px): what the rim bends in. */
const REACH = 56;
const PULSE = 160;
/** Room around the bar for the lens (px); `.glass-bar` in clearglass.css is as much bigger. At the sides it ends with the screen. */
const PAD = 20;
/** How long a lens stays up at least, from the moment a finger comes down (ms): a tap is over too soon to see it. */
const SHOWN = 380;
/**
 * How the lens moves: how long a swing takes (s) and how softly it ends (1 without swinging past). Calmer than the app's other
 * selections (lib/springs.ts), because a big piece of glass travels: the timing of the glass tab bar demo, which the owner found
 * right, and a little longer for the far end of the bar ("Can you make a bit more smoother?", 2026-12-25).
 */
const SLIDE = { beat: 0.35, far: 0.13, ease: 0.88 }, RISE = { beat: 0.31, ease: 0.8 }, SINK = { beat: 0.42, ease: 0.95 }, STRETCH = { beat: 0.38, ease: 0.8 };
/** How much the lens enlarges a name: a short one, and a long one (from 72 px, as "Transactions"). It is as wide as that needs, with some room between the name and its rim (px). */
const ZOOM = 0.23, LEAST = 0.1, CLEAR = 18;
/** How much the frost lightens or darkens the page, by day and by night: `brightness()` of the bar in clearglass.css. */
const BRIGHT = { day: 1.04, night: 0.43 };
/** What a screen is made of: the same list as daybreak.css's glass panels, and the budget tiles. */
const PANES = ':is(.main, .to-review) :is(.card, .tile, .g11, .tcard, .statement, .tx-list-wrap, .table-wrap, .ltile)';
/** The plain colours on them that would be missed behind the glass: icons' discs, charts' bars, dark buttons. */
const SHAPES = '.main :is(.cat-icon.cc, .wk-col > i, .wkb-now > i, .wkb-was > i, .bar-pair > .bar, .btn-primary, .h12-afford)';
const COLOURS = /(?:rgba?|color)\([^)]*\)/g;

/** The picture of the page behind the bar, in dots per px: it is only ever seen bent and soft. */
const SCENE = 1.5;

/* What is behind the bar, drawn by the graphics chip itself: first the sky, then each pane or shape over it. (Painting it on a
   2D canvas and handing that over at every frame took most of the bar's time: it felt laggy.) */
const SCENE_VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize; uniform vec4 uQuad; out vec2 v;
void main() { v = uQuad.xy + a * uQuad.zw; gl_Position = vec4((v + ${REACH}.) / (uSize + ${2 * REACH}.) * 2. - 1., 0., 1.); }`;
const SCENE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform bool uIsSky; uniform float uStrength, uRound, uShade; uniform vec3 uSky[5], uDeep, uFoam; uniform vec4 uGlow[4], uRect, uTop, uBottom, uFront, uBack; uniform vec3 uLiquid;
vec3 sky(vec2 p) {
  vec3 c = uSky[0];
  #define GLOW(I, CORE) c = mix(c, uSky[I + 1], uStrength * (1. - clamp((length((p - uGlow[I].xy) / uGlow[I].zw) - CORE) / (1. - CORE), 0., 1.)));
  GLOW(0, .25) GLOW(1, .25) GLOW(2, .30) GLOW(3, .25)
  return c;
}
float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float below(float y) { return clamp((v.y - y) * ${SCENE} + .5, 0., 1.); }
// the wave of the tiles (\`WAVE\` in Liquid.tsx): 200 units long, 12 high
float crest(vec4 w) { return w.z <= 0. ? uLiquid.x : w.y + w.w * (6. - 3. * sin((v.x - w.x) / w.z * 8. * 3.14159265)) / 12.; }
void main() {
  if (uIsSky) { o = vec4(sky(v), 1.); return; }
  vec2 half_ = uRect.zw * .5, p = v - uRect.xy - half_;
  float inside = clamp(.5 - box(p, half_, uRound) * ${SCENE}, 0., 1.), far = 1. - smoothstep(-10., 16., box(p - vec2(0., 9.), half_ - 6., uRound));
  vec4 c = mix(uTop, uBottom, clamp((v.y - uRect.y) / uRect.w, 0., 1.)); c.rgb *= c.a;
  if (uLiquid.z > 0.) {
    c = mix(c, vec4(uFoam, 1.), uBack.z > 0. ? .45 * below(crest(uBack)) : 0.);
    c = mix(c, vec4(mix(uFoam, uDeep, clamp((v.y - uLiquid.x) / max(uLiquid.y - uLiquid.x, 1.), 0., 1.)), 1.), below(crest(uFront)));
  }
  o = c * inside + vec4(vec3(.11, .098, .188), 1.) * uShade * far * far * (1. - inside);
}`;

const VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize, uPad; out vec2 v;
void main() { v = vec2(a.x, 1. - a.y) * (uSize + 2. * uPad) - uPad; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

// Everything is in CSS px from the bar's top left corner, before the bar swells. Colours are premultiplied: where nothing is drawn, the stylesheet's frost shows.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 uSize; uniform float uNight, uPx, uLift, uInk, uWords, uBright;
uniform float uZoom; uniform vec4 uLens, uTint, uFill; uniform vec3 uAccent, uPlain, uTab[5]; uniform sampler2D uPage, uNames, uText;
const float REACH = ${REACH}.;
float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 slope(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r, n = min(q.x, q.y) > 0. ? q : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
  return n / max(length(n), .001) * sign(p);
}
float edge(float d) { return 1. - smoothstep(-uPx, uPx, d); }
vec4 over(vec4 top, vec4 under) { return top + under * (1. - top.a); }
float barAt(vec2 p) { return box(p - uSize * .5, uSize * .5, uSize.y * .5); }
// soft: how blurred the words are, in halvings of their picture; the frost blurs them as much as the stylesheet does
vec3 page(vec2 p, float soft) { vec2 t = (p + REACH) / (uSize + 2. * REACH); vec4 w = textureLod(uText, t, soft) * uWords; return texture(uPage, t).rgb * (1. - w.a) + w.rgb; }
vec3 frost(vec3 c) { return mix(min(c * uBright, 1.), uTint.rgb, uTint.a); }
vec3 seen(vec2 p) { float in_ = edge(barAt(p)); vec3 c = page(p, 2.4 * in_); return mix(c, frost(c), in_); }
// the names as they were painted, each moved to where its tab is now
vec4 names(vec2 p) {
  if (uInk <= 0. || p.y < 0. || p.y > uSize.y) return vec4(0.);
  for (int i = 0; i < 5; i++) { float x = p.x - uTab[i].x; if (abs(x) < uTab[i].z) return texture(uNames, vec2(uTab[i].y + x, p.y) / uSize) * uInk; }
  return vec4(0.);
}
vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
float light(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// the accent, as far as it reads on what is behind it (4.5:1 with a little to spare); past that it turns towards the names' own colour, as over a dark button by day
vec3 accent(vec3 behind) {
  vec3 plain = linear(uPlain), bright = linear(uAccent); float b = light(linear(behind)) + .05, from = light(plain), to = light(bright);
  float need = (from > b ? b * 5.1 : b / 5.1) - .05, share = abs(to - from) < .001 ? 1. : clamp((need - from) / (to - from), 0., 1.);
  if (from > b ? to >= need : to <= need) share = 1.;
  return pow(mix(plain, bright, share), vec3(1. / 2.2));
}
float d_() { return uLens.w > 0. ? box(v - uLens.xy, uLens.zw, min(uLens.z, uLens.w)) : 1e3; }
void main() {
  float D = barAt(v); vec4 under = vec4(0.);
  // the bar's rim mirrors what is just inside it
  if (D > uPx && d_() > 24.) { o = vec4(0.); return; }
  if (D < uPx && D > -14.) {
    vec2 n = slope(v - uSize * .5, uSize * .5, uSize.y * .5); float t = clamp(1. + D / 14., 0., 1.), k = 24. * t * t, a = pow(t, 1.4) * .9 * edge(D);
    vec3 c = frost(vec3(page(v - n * k * .92, 2.4).r, page(v - n * k, 2.4).g, page(v - n * k * 1.08, 2.4).b));
    float line = (D + .8) / .7; c = mix(c, vec3(1.), exp(-line * line) * mix(.34, .17, uNight));
    under = vec4(c * a, a);
  }
  vec2 q = v - uLens.xy; float r = min(uLens.z, uLens.w), d = r > 0. ? box(q, uLens.zw, r) : 1e3;
  under = over(vec4(uFill.rgb, 1.) * uFill.a * (1. - uLift) * edge(d), under);
  float fall = r > 0. ? exp(-max(box(q - vec2(0., 3.), uLens.zw, r), 0.) / 6.) * mix(.09, .3, uNight) * uLift : 0.;
  vec4 c = over(names(v), over(vec4(0., 0., 0., fall), under));
  if (uLift > 0. && d < uPx) {
    // The lens: larger in the middle, and at its rim it gathers what lies outside it.
    vec2 n = slope(q, uLens.zw, r); float t = clamp(1. + d / 15., 0., 1.), k = 18. * pow(t, 2.3) * uLift;
    vec3 body = vec3(0.), ink = vec3(0.), hold = vec3(0.), sum = vec3(0.);
    // The names do the opposite: they are drawn out towards the rim, and split along one direction. Softer by day: on light glass dark letters split harshly.
    vec2 at = q - n * 7. * t * t * uLift, apart = vec2(1.7, 1.5) * mix(1., 1.8, uNight) * uLift * smoothstep(.25, .8, t); float larger = 1. + uZoom * uLift;
    if (k < .6) { // the flat middle, most of the lens: nothing splits there, one look is enough
      vec4 m = names(uLens.xy + at / larger); ink = m.rgb; hold = vec3(m.a); body = seen(v + n * k); sum = vec3(1.);
    } else for (int i = 0; i < 7; i++) {
      float f = float(i) / 6., by = 1. + mix(.3, .45, uNight) * (f - .5) * 2.; vec3 w = max(vec3(0.), 1. - abs(vec3(f) - vec3(.14, .5, .86)) * 2.7);
      body += w * seen(v + n * k * by); vec4 m = names(uLens.xy + (at + apart * (1. - 2. * f)) / larger); ink += w * m.rgb; hold += w * m.a; sum += w;
    }
    body /= sum; hold /= sum; ink /= sum;
    if (hold.r + hold.g + hold.b > 0.) ink = mix(ink, accent(body) * hold, smoothstep(0., .7, uLift));
    float thin = (d + .5) / .8, inner = (d + 2.6) / 1.5;
    body = mix(body, vec3(1.), exp(-inner * inner) * abs(n.y) * mix(.3, .12, uNight));
    body *= 1. - exp(-thin * thin) * mix(.34, .55, uNight) * mix(1., .35, n.y * n.y);
    float a = max(smoothstep(0., .8, t), 1. - edge(D)) * uLift, held = max(hold.r, max(hold.g, hold.b));
    vec4 lens = over(vec4(body * a, a), under);
    lens = vec4(lens.rgb * (1. - hold) + ink, lens.a + held * (1. - lens.a));
    c = mix(lens, c, smoothstep(-uPx, uPx, d));
  }
  o = clamp(c, 0., 1.);
}`;

function build(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

let able: boolean | null = null;
const solid = () => (typeof matchMedia === 'function' ? matchMedia(SOLID) : null);
const onSolid = (tell: () => void) => { const q = solid(); q?.addEventListener?.('change', tell); return () => q?.removeEventListener?.('change', tell); };
/** False for a person who asked for less transparency, more contrast or forced colours. Follows a change at once. */
export const useClearPanes = (): boolean => useSyncExternalStore(onSolid, () => !solid()?.matches, () => false);

/** Whether this browser, and the person's own settings, take the clear glass. */
export function clearGlassWanted(): boolean {
  if (typeof matchMedia !== 'function' || matchMedia(SOLID).matches) return false;
  if (able === null) {
    const gl = document.createElement('canvas').getContext('webgl2');
    able = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // only asked: give it back
  }
  return able;
}

const board2d = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const pixel = () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); };
let reader: CanvasRenderingContext2D | null | undefined;
const read = new Map<string, [number, number, number, number]>();
/** Any CSS colour as red, green, blue and how solid it is, each a share of 1. */
function rgba(css: string): [number, number, number, number] {
  let c = read.get(css);
  if (!c) {
    reader ??= pixel();
    if (!reader) return [0, 0, 0, 1];
    reader.clearRect(0, 0, 1, 1);
    reader.fillStyle = '#000'; reader.fillStyle = css; reader.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = reader.getImageData(0, 0, 1, 1).data;
    c = [r! / 255, g! / 255, b! / 255, a! / 255];
    if (read.size > 60) read.clear();
    read.set(css, c);
  }
  return c;
}
const rgb = (css: string) => rgba(css).slice(0, 3);

/** What a pane is made of. Read a few times a second, not at every frame. */
interface Look { read: number; pane: boolean; skip: boolean; round: number; top: number[]; bottom: number[]; liquid: HTMLElement | null; deep: number[]; foam: number[]; waves: SVGElement[] }

export interface GlassBar {
  /** Where the bubble belongs, in px from the bar's inner left side: its left side and its width. `held`: it is under a finger, and is there at once. */
  aim(place: { x: number; w: number } | null, held: boolean): void;
  /** A finger is on the bar: the pill rises into the lens, and stays up until it has been seen. Not when the finger was taken away (`gone`): the page scrolled. */
  press(down: boolean, gone?: boolean): void;
  stop(): void;
}
/** Draws the bar's glass into `canvas`, which lies under the tabs of `bar`. `lost` is called if the browser takes the drawing away. */
export function attachGlassBar(bar: HTMLElement, canvas: HTMLCanvasElement, lost: () => void): GlassBar {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  const glass = gl && build(gl, VERTEX, FRAGMENT), scene = gl && build(gl, SCENE_VERTEX, SCENE_FRAGMENT), names = board2d(), text = board2d();
  if (!gl || !glass || !scene || !names || !text) { lost(); return { aim() {}, press() {}, stop() {} }; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const places = (program: WebGLProgram) => {
    const at = new Map<string, WebGLUniformLocation | null>();
    return (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name)); return at.get(name) ?? null; };
  };
  const u = places(glass), su = places(scene);
  gl.useProgram(glass);
  const [behind] = ['uPage', 'uNames', 'uText'].map((name, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, value);
    gl.uniform1i(u(name), i);
    return texture;
  });
  const board = gl.createFramebuffer();

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pictures = new Map<string, HTMLImageElement>();
  let until = 0, raf = 0, timer = 0, last = 0, gone = false, scrolled = 0;
  let sides = -1, wide = -1, pace = 1 / 60, trip = 0;
  let inked = '', worded = -1, wordy = 0;
  // the pill: where it belongs, where it is and how fast it goes; how far it has risen into the lens, and how much its speed flattens it
  let goal: { x: number; w: number } | null = null, held = false, pressed = false, touched = false, at: { x: number; w: number } | null = null, speed = 0, shown = 0;
  const lift = { is: 0, by: 0 }, flat = { is: 0, by: 0 };
  let tabs: { mid: number; half: number }[] = []; // where each name is now
  let painted: { mid: number; half: number }[] = [], faces: { read: number; of: { svg: SVGElement | null; tint: string; label: HTMLElement | null; css: CSSStyleDeclaration | null; text: string }[] } = { read: -1e9, of: [] };
  let shapes: HTMLElement[] = [], listed = -1e9, laid = -1e9, sceneW = 0, sceneH = 0;
  let tokens = { read: -1e9, night: false, sky: [] as number[], strength: 0 };
  let looks = new WeakMap<HTMLElement, Look>();
  let material = { read: -1e9, tint: [0, 0, 0, 0] as number[], accent: [0, 0, 0] as number[], plain: [0, 0, 0] as number[], fill: [0, 0, 0, 0] as number[] };

  /** The bar in the window, and a window place in the bar's own px (it swells under a finger). */
  type Box = { left: number; top: number; bottom: number; width: number; height: number; k: number; of(r: DOMRect): { x: number; y: number; w: number; h: number } };
  const measure = (): Box => {
    const r = bar.getBoundingClientRect(), width = bar.offsetWidth, height = bar.offsetHeight, k = r.width / (width || 1) || 1;
    return { left: r.left, top: r.top, bottom: r.bottom, width, height, k, of: (e) => ({ x: (e.left - r.left) / k, y: (e.top - r.top) / k, w: e.width / k, h: e.height / k }) };
  };
  const lookOf = (el: HTMLElement, now: number): Look => {
    const had = looks.get(el);
    if (had && now - had.read < 300) return had;
    const css = getComputedStyle(el), glassy = css.backgroundImage.match(COLOURS), clear = /^(transparent|rgba\(.*, 0\))$/.test(css.backgroundColor);
    const liquid = el.querySelector<HTMLElement>(':scope > .liquid'), waves = liquid ? [...liquid.querySelectorAll('svg')] : [], deep = css.getPropertyValue('--lq').trim();
    const look: Look = {
      read: now, pane: el.matches(PANES), skip: (clear && !glassy) || !!el.querySelector(':scope > .liquid-tiles'), round: parseFloat(css.borderTopLeftRadius) || 0,
      top: rgba(clear && glassy ? glassy[0]! : css.backgroundColor), bottom: rgba(clear && glassy ? glassy.at(-1)! : css.backgroundColor),
      liquid, waves, deep: rgb(deep || '#000'), foam: rgb(waves[0] ? getComputedStyle(waves[0]).fill : deep || '#000'),
    };
    looks.set(el, look);
    return look;
  };

  /** The page behind the bar: the sky where its two layers are now, then the panes and shapes over it. */
  const layPage = (box: Box, now: number) => {
    if (now - tokens.read > 300) {
      const root = getComputedStyle(document.documentElement), token = (name: string) => root.getPropertyValue(name).trim(), sky = document.querySelector('.sky');
      tokens = { read: now, night: Number(token('--night') || 0) > 0.5, strength: sky ? Number(getComputedStyle(sky).opacity) : 0, sky: [token('--c-bg'), token('--sky-1'), token('--sky-2'), token('--sky-3'), token('--sky-4')].flatMap(rgb) };
    }
    if (now - listed > 120) { shapes = [...document.querySelectorAll<HTMLElement>(`${PANES}, ${SHAPES}`)]; listed = now; }
    const w = box.width + 2 * REACH, h = box.height + 2 * REACH, W = Math.round(w * SCENE), H = Math.round(h * SCENE);
    gl.useProgram(scene);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, board);
    if (W !== sceneW || H !== sceneH) {
      sceneW = W; sceneH = H;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, behind!, 0);
    }
    gl.viewport(0, 0, W, H);
    // each glow's middle and its size, as daybreak.css has them
    const layers = [...document.querySelectorAll('.sky > i')].map((i) => i.getBoundingClientRect());
    const glow = (r: DOMRect | undefined, cx: number, cy: number, rx: number, ry: number) => { if (!r) return [-9e3, -9e3, 1, 1]; const g = box.of(r); return [g.x + g.w * cx, g.y + g.h * cy, g.w * rx, g.h * ry]; };
    gl.uniform2f(su('uSize'), box.width, box.height);
    gl.uniform4f(su('uQuad'), -REACH, -REACH, w, h);
    gl.uniform1i(su('uIsSky'), 1);
    gl.uniform1f(su('uStrength'), tokens.strength);
    gl.uniform3fv(su('uSky'), tokens.sky);
    gl.uniform4fv(su('uGlow'), [...glow(layers[0], 0.6143, 0.4182, 0.3571, 0.4), ...glow(layers[0], 0.3429, 0.5727, 0.3333, 0.3727), ...glow(layers[1], 0.5029, 0.53, 0.4857, 0.45), ...glow(layers[1], 0.5886, 0.3, 0.2857, 0.28)]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.uniform1i(su('uIsSky'), 0);
    gl.enable(gl.BLEND);
    for (const el of shapes) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < box.top - REACH || r.top > box.bottom + REACH) continue;
      const look = lookOf(el, now);
      if (look.skip) continue;
      const { x, y, w, h } = box.of(r), room = look.pane ? 26 : 1;
      gl.uniform4f(su('uQuad'), x - room, y - room, w + 2 * room, h + 2 * room);
      gl.uniform4f(su('uRect'), x, y, w, h);
      gl.uniform1f(su('uRound'), Math.min(look.round, w / 2, h / 2));
      gl.uniform1f(su('uShade'), look.pane ? (tokens.night ? 0.3 : 0.12) : 0);
      gl.uniform4fv(su('uTop'), look.top); gl.uniform4fv(su('uBottom'), look.bottom);
      if (look.liquid) {
        // without the tile's own thin strips: bent once more they become loose lines behind the names
        const l = box.of(look.liquid.getBoundingClientRect()), wave = (el: SVGElement | undefined) => { const s = el && box.of(el.getBoundingClientRect()); return s ? [s.x, s.y, s.w, s.h] : [0, 0, 0, 0]; };
        gl.uniform3f(su('uLiquid'), l.y, l.y + l.h, l.h > 0 ? 1 : 0);
        gl.uniform4fv(su('uFront'), wave(look.waves[0])); gl.uniform4fv(su('uBack'), wave(look.waves[1]));
        gl.uniform3fv(su('uDeep'), look.deep); gl.uniform3fv(su('uFoam'), look.foam);
      } else gl.uniform3f(su('uLiquid'), 0, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(glass);
  };

  /** The page's words near the bar, for the rims to bend: painted once each time the page has come to rest. */
  const layWords = (box: Box) => {
    const w = (box.width + 2 * REACH) * SCENE, h = (box.height + 2 * REACH) * SCENE, top = box.top - REACH, bottom = box.bottom + REACH;
    text.canvas.width = Math.round(w); text.canvas.height = Math.round(h); // also wipes it
    text.setTransform(SCENE, 0, 0, SCENE, REACH * SCENE, REACH * SCENE);
    text.textBaseline = 'alphabetic';
    const away = (r: DOMRect) => r.bottom < top || r.top > bottom, main = document.querySelector('.main');
    const walk = main && document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
      if (n instanceof Text) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      const r = (n as Element).getBoundingClientRect();
      return n instanceof SVGElement || (r.height && away(r)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    });
    for (let n = walk?.nextNode(), left = 160; n && left; n = walk!.nextNode()) {
      const css = getComputedStyle(n.parentElement!), range = document.createRange();
      if (css.visibility !== 'visible') continue;
      text.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; text.fillStyle = css.color;
      text.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
      for (const m of (n as Text).data.matchAll(/\S+/g)) { // word by word: a line may break anywhere
        range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        const r = range.getBoundingClientRect();
        if (!r.width || away(r) || !left--) continue;
        const p = box.of(r), f = text.measureText(m[0]);
        text.fillText(m[0], p.x, p.y + (p.h - f.fontBoundingBoxAscent - f.fontBoundingBoxDescent) / 2 + f.fontBoundingBoxAscent);
      }
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, text.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };

  /** An icon as a picture, in the colour it has now. */
  const picture = (svg: SVGElement, color: string) => {
    const key = `${color}${svg.innerHTML}`;
    let img = pictures.get(key);
    if (!img) {
      const copy = svg.cloneNode(true) as SVGElement;
      copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', '96'); copy.setAttribute('height', '96'); copy.setAttribute('color', color);
      img = new Image();
      img.onload = () => wake(80);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
      pictures.set(key, img);
    }
    return img;
  };
  /** The tabs' icons and names, for the lens to bend: painted and handed over once. After that the chip moves each to where its tab is. False until every icon is ready. */
  const layNames = (box: Box, scale: number, W: number, H: number, now: number): boolean => {
    if (now - faces.read > 300) faces = { read: now, of: [...bar.querySelectorAll<HTMLElement>('.tab')].map((tab) => {
      const svg = tab.querySelector('svg'), label = tab.querySelector<HTMLElement>('.tab-label');
      return { svg, tint: svg ? getComputedStyle(svg).color : '', label, css: label && getComputedStyle(label), text: label?.textContent ?? '' };
    }) };
    const key = faces.of.map((f) => [f.tint, f.css?.color, f.css?.fontWeight, f.text].join()).join('|') + `${W},${H}`;
    const words = faces.of.map((f) => { const r = f.label?.getBoundingClientRect(), i = f.svg?.getBoundingClientRect(); if (!r || !i) return null; const icon = box.of(i); return { r: box.of(r), i: icon, mid: icon.x + icon.w / 2 }; });
    if (key !== inked) {
      if (names.canvas.width !== W || names.canvas.height !== H) { names.canvas.width = W; names.canvas.height = H; }
      names.setTransform(1, 0, 0, 1, 0, 0);
      names.clearRect(0, 0, W, H);
      names.setTransform(scale, 0, 0, scale, 0, 0);
      painted = [];
      for (const [n, { svg, tint, css, text }] of faces.of.entries()) {
        const t = words[n];
        if (!t || !svg || !css) continue;
        const img = picture(svg, tint);
        if (!img.complete || !img.naturalWidth) return false;
        names.drawImage(img, t.i.x, t.i.y, t.i.w, t.i.h);
        names.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; names.fillStyle = css.color; names.textBaseline = 'alphabetic';
        names.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
        const m = names.measureText(text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
        names.fillText(text, t.mid - m.width / 2, t.r.y + (t.r.h - up - down) / 2 + up);
        painted.push({ mid: t.mid, half: Math.max(t.i.w, m.width) / 2 + 1.5 });
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, names.canvas);
      inked = key;
    }
    tabs = words.flatMap((w, i) => (w && painted[i] ? [{ mid: w.mid, half: painted[i].half }] : []));
    gl.uniform3fv(u('uTab'), Array.from({ length: 5 }, (_, i) => [words[i]?.mid ?? -9e3, painted[i]?.mid ?? 0, painted[i]?.half ?? 0]).flat());
    return true;
  };

  /** One step of a spring towards `to`: `beat` is how long it takes, `ease` 1 stops dead and less swings past. */
  const spring = (s: { is: number; by: number }, to: number, beat: number, ease: number, dt: number) => {
    const w = (2 * Math.PI) / beat;
    s.by += (w * w * (to - s.is) - 2 * ease * w * s.by) * dt;
    s.is += s.by * dt;
  };
  /** Moves the pill or lens on by `dt` seconds. True while it is still on its way. */
  const swim = (dt: number, now: number): boolean => {
    const rest = () => { touched = held || pressed; speed = lift.is = lift.by = flat.is = flat.by = 0; return false; };
    if (!goal) { at = null; return rest(); }
    if (!at || still.matches) { at = { ...goal }; return rest(); }
    if (held) { // exactly under the finger
      speed += ((goal.x + goal.w / 2 - at.x - at.w / 2) / dt - speed) * (1 - Math.exp(-dt / 0.04));
      at = { ...goal };
    }
    const mid = { is: at.x + at.w / 2, by: speed }, to = goal.x + goal.w / 2, steps = Math.ceil(dt / 0.004), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (!held) { spring(mid, to, SLIDE.beat + SLIDE.far * trip, SLIDE.ease, h); at.w += (goal.w - at.w) * (1 - Math.exp(-h * 13)); }
      const up = held || pressed || (touched && (now < shown || Math.abs(to - mid.is) > 14)); // a tap: up, over, and down again on arrival
      const way = up ? RISE : SINK;
      spring(lift, up ? 1 : 0, way.beat, way.ease, h);
      spring(flat, Math.min(1, Math.abs(held ? speed : mid.by) / 700), STRETCH.beat, STRETCH.ease, h);
    }
    if (!held) { at.x = mid.is - at.w / 2; speed = mid.by; }
    if (!held && !pressed && !(touched && now < shown) && Math.abs(to - mid.is) + Math.abs(goal.w - at.w) < 0.1 && Math.abs(speed) < 3 && Math.abs(lift.is) + Math.abs(flat.is) < 0.004 && Math.abs(lift.by) + Math.abs(flat.by) < 0.05) { at = { ...goal }; return rest(); }
    return !(held || pressed) || Math.abs(speed) > 3 || Math.abs(lift.is - 1) + Math.abs(lift.by) + Math.abs(flat.by) > 0.02;
  };

  const draw = (now: number) => {
    const box = measure();
    if (!box.width || box.top > innerHeight || gl.isContextLost()) return;
    // one late frame (the new page is put on the screen) goes on at the usual pace: the lens pauses for a moment instead of leaping after its time
    const took = Math.max(0.004, (now - last) / 1000), dt = Math.min(took, pace * 1.25, 0.034); last = now;
    if (took < 0.05) pace += (took - pace) * 0.2; // not from the few drawings a second at rest
    const scale = Math.min(3, devicePixelRatio || 1), side = Math.max(0, Math.min(PAD, bar.offsetLeft)), W = Math.round((box.width + 2 * side) * scale), H = Math.round((box.height + 2 * PAD) * scale);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    if (side !== sides || box.width !== wide) { sides = side; wide = box.width; canvas.style.left = `${-side - bar.clientLeft}px`; canvas.style.width = `${wide + 2 * side}px`; }
    // while only the lens moves, the page behind (its slow sky and waves) is brought up to date some 10 times a second
    if (now - scrolled < 200 || now - laid > 90) { layPage(box, now); laid = now; }
    // its words come back once it stands still
    if (now - scrolled > 140 && worded < scrolled) { layWords(box); worded = now; if (still.matches) wordy = 1; }
    const words = worded > scrolled ? 1 : 0;
    wordy = words ? Math.min(1, wordy + dt / 0.15) : 0;
    if (wordy < 1) until = Math.max(until, now + 200);

    if (swim(dt, now)) until = Math.max(until, now + 80);
    const lens = at && bar.querySelector<HTMLElement>('.tab-lens'), up = Math.max(0, Math.min(1.12, lift.is)), risen = up > 0.01;
    // the names are painted once ahead, so that the first touch does not wait for them
    const pictured = (risen || !inked) && !still.matches && layNames(box, scale, Math.round(box.width * scale), Math.round(box.height * scale), now) && risen;
    if (pictured !== bar.hasAttribute('data-pictured')) bar.toggleAttribute('data-pictured', pictured);
    const swell = !still.matches && (held || pressed || up > 0.5);
    if (swell !== bar.hasAttribute('data-lifted')) bar.toggleAttribute('data-lifted', swell);

    if (now - material.read > 300) material = { read: now, tint: rgba(getComputedStyle(bar).backgroundColor), accent: rgb(getComputedStyle(bar).getPropertyValue('--c-accent').trim()), plain: rgb(getComputedStyle(bar).getPropertyValue('--c-text').trim()), fill: lens ? rgba(getComputedStyle(lens).color) : [0, 0, 0, 0] };
    gl.uniform2f(u('uSize'), box.width, box.height);
    gl.uniform2f(u('uPad'), side, PAD);
    gl.uniform1f(u('uPx'), 0.6 / scale + 0.1);
    gl.uniform1f(u('uNight'), tokens.night ? 1 : 0);
    gl.uniform1f(u('uBright'), tokens.night ? BRIGHT.night : BRIGHT.day);
    gl.uniform4fv(u('uTint'), material.tint); gl.uniform4fv(u('uFill'), material.fill);
    gl.uniform1f(u('uLift'), Math.min(1, up));
    gl.uniform1f(u('uInk'), pictured ? 1 : 0);
    gl.uniform1f(u('uWords'), wordy);
    // the pill fills the bar but for a thin margin; the lens stands a fifth taller than the bar, and gives height for width as it speeds up
    const f = Math.max(0, Math.min(1.1, flat.is)), tall = lens ? lens.offsetHeight / 2 : 0;
    const mid = at ? bar.clientLeft + at.x + at.w / 2 : 0;
    const under = tabs.reduce<{ mid: number; half: number } | null>((a, b) => (a && Math.abs(a.mid - mid) <= Math.abs(b.mid - mid) ? a : b), null);
    // all of it over a tab, nothing of it half way to the next
    const over = under ? Math.max(0, Math.min(1, (44 - Math.abs(under.mid - mid)) / 32)) : 0, grow = under ? LEAST + (ZOOM - LEAST) * Math.max(0, Math.min(1, (36 - under.half) / 9)) : 0;
    const least = at ? Math.max(at.w / 2 + 11, 46) : 0, wideHalf = least + Math.max(0, (under?.half ?? 0) * (1 + grow) + CLEAR - least) * over;
    gl.uniform1f(u('uZoom'), grow * over);
    gl.uniform3fv(u('uAccent'), tokens.night ? material.plain : material.accent); gl.uniform3fv(u('uPlain'), material.plain);
    gl.uniform4fv(u('uLens'), at && lens ? [mid, bar.clientTop + lens.offsetTop + tall, at.w / 2 + up * (wideHalf - at.w / 2 + 7 * f), tall + up * (box.height * 0.6 - tall - 6 * f)] : [0, 0, 0, 0]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const frame = () => {
    raf = 0;
    if (gone || document.hidden) return;
    const now = performance.now();
    draw(now);
    if (!bar.offsetWidth) return; // wide screens have no bottom bar: wait until its size changes
    if (now < until) raf = requestAnimationFrame(frame);
    else if (!still.matches) { clearTimeout(timer); timer = window.setTimeout(() => { raf ||= requestAnimationFrame(frame); }, PULSE); }
  };
  /** Draws at every frame for the next `ms`. */
  function wake(ms = 260) { until = Math.max(until, performance.now() + ms); clearTimeout(timer); raf ||= requestAnimationFrame(frame); }

  const onScroll = () => { scrolled = performance.now(); wake(220); }, onMove = () => wake(700), onLost = (e: Event) => { e.preventDefault(); lost(); };
  const onShow = () => { if (!document.hidden) wake(); }, onTheme = () => { read.clear(); looks = new WeakMap(); tokens.read = laid = material.read = worded = -1e9; inked = ''; wake(400); };
  const size = new ResizeObserver(() => wake());
  size.observe(bar); size.observe(document.body);
  const themes = new MutationObserver(onTheme);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look', 'data-dark-style'] });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  window.addEventListener('scroll', onScroll, { passive: true });
  for (const e of ['transitionrun', 'transitionend', 'pointerdown', 'pointermove', 'pointerup'] as const) bar.parentElement!.addEventListener(e, onMove, { passive: true });
  document.addEventListener('visibilitychange', onShow);
  dark.addEventListener('change', onTheme);
  still.addEventListener('change', onTheme);
  canvas.addEventListener('webglcontextlost', onLost);
  wake(2600); // the tiles are filling
  return {
    aim(place, now) { if (!now && !held) worded = -1; if (place && at && (!goal || held || Math.abs(goal.x - place.x) > 1)) trip = Math.min(1, Math.abs(place.x + place.w / 2 - at.x - at.w / 2) / Math.max(1, bar.offsetWidth * 0.75)); goal = place && { x: place.x, w: place.w }; if (held && !now && at && Math.abs(speed) < 30) speed = 0; held = now; wake(300); },
    press(down, away) { if (down) { worded = -1; touched = true; shown = performance.now() + SHOWN; } else if (away) { shown = 0; touched = held; } pressed = down; wake(300); },
    stop() {
    gone = true;
    cancelAnimationFrame(raf); clearTimeout(timer);
    size.disconnect(); themes.disconnect();
    window.removeEventListener('scroll', onScroll);
    for (const e of ['transitionrun', 'transitionend', 'pointerdown', 'pointermove', 'pointerup'] as const) bar.parentElement?.removeEventListener(e, onMove);
    document.removeEventListener('visibilitychange', onShow);
    dark.removeEventListener('change', onTheme);
    still.removeEventListener('change', onTheme);
    canvas.removeEventListener('webglcontextlost', onLost);
    bar.removeAttribute('data-pictured'); bar.removeAttribute('data-lifted');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // iPhones allow few of these at once
    },
  };
}
