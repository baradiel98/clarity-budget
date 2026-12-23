/**
 * Clear glass for the phone's bottom bar, on every screen in the Clear bar style (owner, 2026-12-23: "I like the A").
 *
 * What is behind the bar stays crisp and bends around its rim, and the lens on the current tab bends it once more. While the
 * lens slides it also takes the icons and names under it into its rim.
 *
 * - CSS cannot bend a page outside Chromium, so the bar draws what is behind it from the page's own shapes: Daybreak's sky
 *   (where its two layers are now), the panes, and the liquid with its waves. Words and amounts behind the bar are never
 *   drawn: nothing shows through under the tab names.
 * - One small WebGL2 canvas, the size of the bar. It redraws at every frame only while something moves (the lens, a finger,
 *   the page); otherwise ten times a second, the pace of the sky's own drift, and not at all with Reduce Motion, with the
 *   page in the background or the bar away.
 * - Without WebGL2, or with reduced transparency, more contrast or forced colours, the bar stays as the stylesheet has it.
 */
import { useSyncExternalStore } from 'react';

const SOLID = '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';
/** How far outside the bar the picture reaches (px): what the rim bends in. */
const REACH = 56;
const PULSE = 100;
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
// the wave of the tiles (\`WAVE\` in Budget.tsx): 200 units long, 12 high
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
in vec2 a; uniform vec2 uSize; out vec2 v;
void main() { v = vec2(a.x, 1. - a.y) * uSize; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

// Everything is in CSS px from the bar's top left corner.
/* The bar's own glass. It does not depend on the bubble, so it is drawn only when the page behind it is, and kept. */
const BAR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 uSize; uniform float uNight; uniform sampler2D uPage;
const float REACH = ${REACH}.;
vec3 behind(vec2 p) { return texture(uPage, (p + REACH) / (uSize + 2. * REACH)).rgb; }
float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 slope(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r, n = min(q.x, q.y) > 0. ? q : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
  return n / max(length(n), .001) * sign(p);
}
// Tab names keep their contrast: by day the glass is never darker, by night never lighter, than they need. It eases into
// that limit, so edges stay visible inside it.
vec3 readable(vec3 c, float day, float night) {
  vec3 l = pow(max(c, 0.), vec3(2.2)); float y = dot(l, vec3(.2126, .7152, .0722));
  if (uNight < .5) { float to = day + log(1. + exp((y - day) * 16.)) / 16.; l = mix(l, vec3(1.), clamp((to - y) / max(1. - y, .001), 0., 1.)); }
  else l *= night * (1. - exp(-y / night)) / max(y, .001);
  return pow(l, vec3(1. / 2.2));
}
vec3 rich(vec3 c, float s) { return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, s), 0., 1.); }
// The edge catches light in the glass's own colour, never as a white line (owner): most where the light comes in and where it leaves.
vec3 edge(vec3 c, vec2 n, float d, float k) {
  float e = (d + .9) / .8, lit = dot(n, vec2(-.5, -.86));
  return mix(c, clamp(rich(c, 1.25) * 1.35 + .16, 0., 1.), clamp(exp(-e * e) * (max(lit, 0.) * .9 + max(-lit, 0.) * .7 + .12) * k, 0., 1.));
}
vec3 bar(vec2 p) {
  vec2 half_ = uSize * .5, q = p - half_; float r = half_.y, d = box(q, half_, r); vec2 n = slope(q, half_, r);
  float k = pow(clamp(1. + d / (r * .94), 0., 1.), 2.6) * 70.; // a thick drop: the bend starts near the middle and is strong at the edge
  vec3 c = vec3(behind(p - n * k * .95).r, behind(p - n * k).g, behind(p - n * k * 1.05).b);
  c = rich(c, mix(1.25, 1.1, uNight)); c = mix(c, vec3(1.), .14 * (1. - uNight)) * mix(1., .82, uNight);
  return edge(readable(c, .32, .17), n, d, mix(.6, .45, uNight));
}
void main() { o = vec4(bar(vec2(v.x, uSize.y - v.y)), 1.); }`;

/* The bubble: a drop of water on the bar. uDrop is its middle and half its width and height; uSway how far it is stretched, to
   the right (+) or the left (-): the end in front stays round and full, the end behind draws out thinner. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 uSize; uniform float uNight, uPx, uMove, uInk, uSway;
uniform vec4 uDrop, uName; uniform vec3 uTab[5]; uniform sampler2D uGlass, uNames;
vec3 bar(vec2 p) { return texture(uGlass, p / uSize).rgb; }
float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// Tab names keep their contrast: by day the glass is never darker, by night never lighter, than they need. It eases into
// that limit, so edges stay visible inside it.
vec3 readable(vec3 c, float day, float night) {
  vec3 l = pow(max(c, 0.), vec3(2.2)); float y = dot(l, vec3(.2126, .7152, .0722));
  if (uNight < .5) { float to = day + log(1. + exp((y - day) * 16.)) / 16.; l = mix(l, vec3(1.), clamp((to - y) / max(1. - y, .001), 0., 1.)); }
  else l *= night * (1. - exp(-y / night)) / max(y, .001);
  return pow(l, vec3(1. / 2.2));
}
vec3 rich(vec3 c, float s) { return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, s), 0., 1.); }
// the names as they were painted, each moved to where its tab is now
vec4 names(vec2 p) {
  for (int i = 0; i < 5; i++) { float x = p.x - uTab[i].x; if (abs(x) < uTab[i].z) return texture(uNames, vec2(uTab[i].y + x, p.y) / uSize) * uInk; }
  return vec4(0.);
}
// Two circles, a full one in front and a smaller one behind, with a skin drawn tight around both and bellied out a little, as
// surface tension does: no part of it is a straight line.
float drop(vec2 p) {
  float s = abs(uSway), R = uDrop.w * (1. - .05 * s), wide = uDrop.z * (1. + .2 * s), h = max(2. * (wide - R), 1.), r = max(R * (1. - .36 * s), R - .8 * h);
  p.x *= uSway < 0. ? -1. : 1.;
  float across = p.x / wide; p.x = wide - R - p.x - .1 * s * wide; p.y = abs(p.y); // from the front circle's middle, backwards
  float b = (R - r) / h, a = sqrt(1. - b * b), k = dot(p, vec2(a, -b)), d;
  if (k < 0.) d = length(p) - R; else if (k > a * h) d = length(p - vec2(h, 0.)) - r; else d = dot(p, vec2(b, a)) - R;
  return d - 1.8 * (max(0., 1. - across * across) - .45);
}
void main() {
  float cover = 1. - smoothstep(-uPx, uPx, box(v - uSize * .5, uSize * .5, uSize.y * .5));
  if (cover <= 0.) { o = vec4(0.); return; }
  vec2 q = v - uDrop.xy; float r = uDrop.w, d = r > 0. ? drop(q) : 1e3;
  vec4 word = names(v);
  vec3 outside = bar(v);
  if (r > 0. && d < 40.) {
    float fall = 1. - smoothstep(-8., 15., drop(q - vec2(1., 6.)));
    outside *= 1. - fall * fall * mix(.2, .5, uNight);
  }
  outside = outside * (1. - word.a) + word.rgb;
  vec3 c = outside;
  if (d < uPx) {
    vec2 n = vec2(drop(q + vec2(.75, 0.)) - drop(q - vec2(.75, 0.)), drop(q + vec2(0., .75)) - drop(q - vec2(0., .75)));
    n /= max(length(n), .001);
    float t = clamp(1. + d / (r * .8), 0., 1.), reach = pow(clamp(1. + d / (r * .95), 0., 1.), 1.8);
    // at rest the bend grows from the middle out, as a drop's surface does; on the move it takes the icon with it, and the light
    // splits a little (sideways mostly: the bar is low, and a strong pull upwards smears the icon)
    float k = mix(pow(t, 2.3) * 1.75, reach * .8, uMove) * 26., split = .03 + .04 * uMove; // water hardly splits light
    vec2 from = uDrop.xy + q / 1.06;
    vec3 light = vec3(0.), ink = vec3(0.), hold = vec3(0.), sum = vec3(0.);
    for (int s = 0; s < 7; s++) {
      float f = float(s) / 6.; vec3 w = max(vec3(0.), 1. - abs(vec3(f) - vec3(.14, .5, .86)) * 2.7);
      float by = 1. + split * (f - .5) * 2.;
      light += w * bar(from - n * k * by); sum += w;
      if (uInk > 0.) { vec4 m = names(uDrop.xy + q / mix(1., 1.06, uMove) - n * vec2(1., .16) * k * mix(.05, .5, uMove) * by); ink += w * m.rgb; hold += w * m.a; }
    }
    light /= sum; ink /= sum; hold /= sum;
    light = readable(light * mix(1.02, 1.2, uNight), .34, .16);
    light = mix(light, vec3(1.), mix(.26, .08, uNight) * (1. - .45 * t * t));
    // Light goes in at the top left, where the drop is a little darker, and gathers inside the lower right. Wide and soft, in the
    // glass's own colour: no line around it, no gloss (owner).
    float lit = dot(n, vec2(-.42, -.91)), line = mix(1., smoothstep(0., 4., box(v - uName.xy, uName.zw, 1.)), uNight);
    float shade = exp(d / 9.) * smoothstep(-.35, 1., lit), pool = exp(-pow((d + 5.) / 6.5, 2.)) * smoothstep(-.1, 1., -lit), skin = exp(-pow((d + .5) / 1.1, 2.));
    light *= 1. - mix(.1, .22, uNight) * shade - mix(.05, .08, uNight) * skin;
    light = mix(light, clamp(rich(light, 1.2) * mix(1.12, 1.5, uNight) + .07, 0., 1.), pool * mix(.85, .6, uNight) * line);
    light = light * (1. - hold) + ink;
    c = mix(light, outside * .97, smoothstep(-uPx, uPx, d));
  }
  o = vec4(clamp(c, 0., 1.) * cover, cover);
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

/** Draws the bar's glass into `canvas`, which lies under the tabs of `bar`. `lost` is called if the browser takes the drawing away. */
export interface GlassBar {
  /** Where the bubble belongs, in px from the bar's inner left side: its left side and its width. `held`: it is under a finger, and is there at once. */
  aim(place: { x: number; w: number } | null, held: boolean): void;
  /** A finger is on the bar: the bubble swells a little. */
  press(down: boolean): void;
  stop(): void;
}
export function attachGlassBar(bar: HTMLElement, canvas: HTMLCanvasElement, lost: () => void): GlassBar {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  const glass = gl && build(gl, VERTEX, FRAGMENT), own = gl && build(gl, VERTEX, BAR_FRAGMENT), scene = gl && build(gl, SCENE_VERTEX, SCENE_FRAGMENT), names = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!gl || !glass || !own || !scene || !names) { lost(); return { aim() {}, press() {}, stop() {} }; }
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
  const u = places(glass), bu = places(own), su = places(scene);
  gl.useProgram(glass);
  const [behind, , kept] = ['uPage', 'uNames', 'uGlass'].map((name, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, value);
    if (i) gl.uniform1i(u(name), i);
    return texture;
  });
  gl.useProgram(own);
  gl.uniform1i(bu('uPage'), 0);
  const board = gl.createFramebuffer(), shelf = gl.createFramebuffer();

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pictures = new Map<string, HTMLImageElement>();
  let until = 0, raf = 0, timer = 0, last = 0, gone = false, scrolled = 0;
  let pace = 0, inked = '', keptW = 0, keptH = 0;
  // the bubble: where it belongs, where it is and how fast it goes; how far it is stretched (`sway`) and swollen (`swell`)
  let goal: { x: number; w: number } | null = null, held = false, pressed = false, at: { x: number; w: number } | null = null, speed = 0;
  const sway = { is: 0, by: 0 }, swell = { is: 0, by: 0 };
  let painted: { mid: number; half: number }[] = [], faces: { read: number; of: { svg: SVGElement | null; tint: string; label: HTMLElement | null; css: CSSStyleDeclaration | null; text: string }[] } = { read: -1e9, of: [] };
  let shapes: HTMLElement[] = [], listed = -1e9, laid = -1e9, sceneW = 0, sceneH = 0;
  let tokens = { read: -1e9, night: false, sky: [] as number[], strength: 0 };
  let looks = new WeakMap<HTMLElement, Look>();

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
  const layPage = (box: DOMRect, now: number) => {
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
    const glow = (r: DOMRect | undefined, cx: number, cy: number, rx: number, ry: number) => (r ? [r.left - box.left + r.width * cx, r.top - box.top + r.height * cy, r.width * rx, r.height * ry] : [-9e3, -9e3, 1, 1]);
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
      const x = r.left - box.left, y = r.top - box.top, room = look.pane ? 26 : 1;
      gl.uniform4f(su('uQuad'), x - room, y - room, r.width + 2 * room, r.height + 2 * room);
      gl.uniform4f(su('uRect'), x, y, r.width, r.height);
      gl.uniform1f(su('uRound'), Math.min(look.round, r.width / 2, r.height / 2));
      gl.uniform1f(su('uShade'), look.pane ? (tokens.night ? 0.3 : 0.12) : 0);
      gl.uniform4fv(su('uTop'), look.top); gl.uniform4fv(su('uBottom'), look.bottom);
      if (look.liquid) {
        // without the tile's own thin strips: bent once more they become loose lines behind the names
        const l = look.liquid.getBoundingClientRect(), wave = (el: SVGElement | undefined) => { const s = el?.getBoundingClientRect(); return s ? [s.left - box.left, s.top - box.top, s.width, s.height] : [0, 0, 0, 0]; };
        gl.uniform3f(su('uLiquid'), l.top - box.top, l.bottom - box.top, l.height > 0 ? 1 : 0);
        gl.uniform4fv(su('uFront'), wave(look.waves[0])); gl.uniform4fv(su('uBack'), wave(look.waves[1]));
        gl.uniform3fv(su('uDeep'), look.deep); gl.uniform3fv(su('uFoam'), look.foam);
      } else gl.uniform3f(su('uLiquid'), 0, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    // the bar's glass over it, kept for as long as nothing behind it moves
    gl.useProgram(own);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shelf);
    if (keptW !== canvas.width || keptH !== canvas.height) {
      keptW = canvas.width; keptH = canvas.height;
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, keptW, keptH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, kept!, 0);
    }
    gl.viewport(0, 0, keptW, keptH);
    gl.uniform2f(bu('uSize'), box.width, box.height);
    gl.uniform1f(bu('uNight'), tokens.night ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(glass);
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
  /** The tabs' icons and names, for the bubble to bend: painted and handed over once. After that the chip moves each to where its tab is. False until every icon is ready. */
  const layNames = (box: DOMRect, scale: number, W: number, H: number, now: number): boolean => {
    if (now - faces.read > 300) faces = { read: now, of: [...bar.querySelectorAll<HTMLElement>('.tab')].map((tab) => {
      const svg = tab.querySelector('svg'), label = tab.querySelector<HTMLElement>('.tab-label');
      return { svg, tint: svg ? getComputedStyle(svg).color : '', label, css: label && getComputedStyle(label), text: label?.textContent ?? '' };
    }) };
    const key = faces.of.map((f) => [f.tint, f.css?.color, f.css?.fontWeight, f.text].join()).join('|') + `${W},${H}`;
    const words = faces.of.map((f) => { const r = f.label?.getBoundingClientRect(), i = f.svg?.getBoundingClientRect(); return r && i ? { r, i, mid: i.left + i.width / 2 - box.left } : null; });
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
        names.drawImage(img, t.i.left - box.left, t.i.top - box.top, t.i.width, t.i.height);
        names.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; names.fillStyle = css.color; names.textBaseline = 'alphabetic';
        names.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
        const m = names.measureText(text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
        names.fillText(text, t.mid - m.width / 2, t.r.top - box.top + (t.r.height - up - down) / 2 + up);
        painted.push({ mid: t.mid, half: Math.max(t.i.width, m.width) / 2 + 1.5 });
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, names.canvas);
      inked = key;
    }
    gl.uniform3fv(u('uTab'), Array.from({ length: 5 }, (_, i) => [words[i]?.mid ?? -9e3, painted[i]?.mid ?? 0, painted[i]?.half ?? 0]).flat());
    return true;
  };

  /** One step of a spring towards `to`: `beat` is how long it takes, `ease` 1 stops dead and less swings past. */
  const spring = (s: { is: number; by: number }, to: number, beat: number, ease: number, dt: number) => {
    const w = (2 * Math.PI) / beat;
    s.by += (w * w * (to - s.is) - 2 * ease * w * s.by) * dt;
    s.is += s.by * dt;
  };
  /** Moves the bubble on by `dt` seconds. True while it is still on its way or wobbling. */
  const swim = (dt: number): boolean => {
    if (!goal) { at = null; speed = 0; return false; }
    if (!at || still.matches) { at = { ...goal }; speed = sway.is = sway.by = swell.is = swell.by = 0; return false; }
    if (held) { // exactly under the finger
      speed += ((goal.x + goal.w / 2 - at.x - at.w / 2) / dt - speed) * (1 - Math.exp(-dt / 0.04));
      at = { ...goal };
    }
    const mid = { is: at.x + at.w / 2, by: speed }, steps = Math.ceil(dt / 0.004), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (!held) { spring(mid, goal.x + goal.w / 2, 0.34, 0.88, h); at.w += (goal.w - at.w) * (1 - Math.exp(-h * 16)); }
      spring(sway, Math.max(-1, Math.min(1, (held ? speed : mid.by) / 1000)), 0.3, 0.42, h);
      spring(swell, held ? 1 : pressed ? 0.55 : 0, 0.34, 0.45, h);
    }
    if (!held) { at.x = mid.is - at.w / 2; speed = mid.by; }
    if (!held && Math.abs(goal.x - at.x) + Math.abs(goal.w - at.w) < 0.1 && Math.abs(speed) < 3 && Math.abs(sway.is) + Math.abs(swell.is) < 0.004 && Math.abs(sway.by) + Math.abs(swell.by) < 0.05) { at = { ...goal }; speed = sway.is = sway.by = swell.is = swell.by = 0; return false; }
    return held ? Math.abs(speed) > 3 || Math.abs(sway.by) + Math.abs(swell.by) > 0.05 : true;
  };

  const draw = (now: number) => {
    const box = bar.getBoundingClientRect();
    if (!box.width || box.top > innerHeight || gl.isContextLost()) return;
    const dt = Math.min(0.032, Math.max(0.004, (now - last) / 1000)); last = now; // after a pause the bubble goes on from where it was, it does not leap
    // twice as sharp as px is as sharp as bent glass can be seen, also on phones with three dots per px
    const scale = Math.min(2, devicePixelRatio || 1), W = Math.round(box.width * scale), H = Math.round(box.height * scale);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    // while only the lens moves, the page behind (its slow sky and waves) is brought up to date some 10 times a second
    if (now - scrolled < 200 || now - laid > 90) { layPage(box, now); laid = now; }

    if (swim(dt)) until = Math.max(until, now + 80);
    const fast = Math.min(1, Math.abs(speed) / 700);
    pace += (fast - pace) * (1 - Math.exp(-dt / (fast > pace ? 0.03 : 0.09)));
    if (pace < 0.01) pace = 0; else until = Math.max(until, now + 80);
    const lens = at && bar.querySelector<HTMLElement>('.tab-lens');
    // the names are painted once ahead, so that the first slide does not wait for them
    const moving = (pace > 0 || held) && !still.matches, pictured = (moving || !inked) && !still.matches && layNames(box, scale, W, H, now) && moving;
    if (pictured !== bar.hasAttribute('data-pictured')) bar.toggleAttribute('data-pictured', pictured);

    gl.uniform2f(u('uSize'), box.width, box.height);
    gl.uniform1f(u('uPx'), 0.6 / scale + 0.1);
    gl.uniform1f(u('uNight'), tokens.night ? 1 : 0);
    gl.uniform1f(u('uMove'), pace);
    gl.uniform1f(u('uInk'), pictured ? 1 : 0);
    const tall = lens ? lens.offsetHeight / 2 : 0, big = 1 + 0.1 * swell.is;
    gl.uniform1f(u('uSway'), Math.max(-1.1, Math.min(1.1, sway.is)));
    gl.uniform4fv(u('uDrop'), at && lens ? [bar.clientLeft + at.x + at.w / 2, bar.clientTop + lens.offsetTop + tall, (at.w / 2) * big, Math.min(tall * big, box.height / 2 - 2)] : [0, 0, 0, 0]);
    const name = bar.querySelector<HTMLElement>('.tab[aria-current] .tab-label')?.getBoundingClientRect();
    gl.uniform4fv(u('uName'), name ? [name.left - box.left + name.width / 2, name.top - box.top + name.height / 2, name.width / 2 + 1, name.height / 2] : [-9e3, 0, 1, 1]);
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
  const onShow = () => { if (!document.hidden) wake(); }, onTheme = () => { read.clear(); looks = new WeakMap(); tokens.read = laid = -1e9; inked = ''; wake(400); };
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
    aim(place, now) { goal = place && { x: place.x, w: place.w }; if (held && !now && at && Math.abs(speed) < 30) speed = 0; held = now; wake(300); },
    press(down) { pressed = down; wake(300); },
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
    bar.removeAttribute('data-pictured');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // iPhones allow few of these at once
    },
  };
}
