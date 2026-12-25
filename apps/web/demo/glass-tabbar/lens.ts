/**
 * The bar and its raised lens as clear glass, drawn with WebGL2 so that they bend what is behind them in Safari too.
 *
 * A browser does not let a page read what is painted under an element. So whoever puts the bar on a page also says what is
 * behind it: a picture and where it lies (`Backdrop`). At rest a frame is drawn only when that moves or changes.
 */
import { BAR_GROW, HEIGHT, SIDE, TAB, ZOOM, barWidth } from './feel';

/** What lies behind the bar. `picture` is handed to the graphics chip again only when `version` changes. */
export interface Backdrop {
  picture: TexImageSource;
  version: number;
  /** Where the picture is in the window (px). */
  left: number; top: number; width: number; height: number;
}
export interface Lens { x: number; halfW: number; halfH: number; lift: number }
export interface LensDrawing {
  /** The tabs' icons and names as they stand in the bar. Only where they are counts, not their colour. */
  names(picture: HTMLCanvasElement): void;
  /** Draws one frame. `bar`: the bar's left top corner in the window. */
  draw(lens: Lens, backdrop: Backdrop, bar: { left: number; top: number }): void;
  stop(): void;
}

/** Room around the bar for the lens and its shadow (px). At the sides the lens goes further out. Every px costs time: 48 all round halved the frames at three dots per px. */
export const ROOM = { x: 44, y: 26 };
/** Dots drawn per px. */
export const dots = (): number => Math.min(3, Math.max(2, devicePixelRatio || 1));

const AROUND = `vec2(${ROOM.x}., ${ROOM.y}.)`;
const VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize; uniform vec4 uPlace; uniform float uTexel; uniform sampler2D uBack; out vec2 v; flat out float dim;
void main() {
  // Over a bright page the glass is darkened as a whole, so that its white names can still be read.
  float light = 0.;
  for (int i = 0; i < 5; i++) light += dot(textureLod(uBack, (uSize * vec2((float(i) + .5) / 5., .5) - uPlace.xy) / uPlace.zw, log2(max(uTexel * 40., 1.))).rgb, vec3(.2126, .7152, .0722)) / 5.;
  dim = min(1., .44 / ((-.335 * light + .914) * light + .128));
  v = vec2(a.x, 1. - a.y) * (uSize + 2. * ${AROUND}) - ${AROUND}; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

/** The page as a wide, soft glow of its colours. Drawn small, and only when the page moves: every dot of the glass needs it. */
const GLOW = `#version 300 es
precision highp float;
in vec2 v; flat in float dim; out vec4 o; uniform vec4 uPlace; uniform float uTexel; uniform sampler2D uBack;
void main() {
  vec3 sum = vec3(0.); float all = 0., level = max(0., log2(uTexel * 11.));
  for (int i = 0; i < 10; i++) {
    float f = (float(i) + .5) / 10., turn = float(i) * 2.39996, w = 1.2 - f;
    sum += w * textureLod(uBack, (v + vec2(cos(turn), sin(turn)) * sqrt(f) * 24. - uPlace.xy) / uPlace.zw, level).rgb; all += w;
  }
  o = vec4(sum / all, 1.);
}`;
const SMALL = 3;

// Places are px from the resting bar's left top corner. Colours are premultiplied.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; flat in float dim; out vec4 o;
uniform vec2 uSize; uniform vec4 uLens, uPlace; uniform float uPx, uLod, uTexel; uniform sampler2D uBack, uNames, uGlow;
float box(vec2 p, vec2 h) { float r = min(h.x, h.y); vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// the way out of the shape, at right angles to its edge
vec2 normal(vec2 p, vec2 h) {
  vec2 q = abs(p) - h + min(h.x, h.y), n = min(q.x, q.y) > 0. ? q : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
  return n / max(length(n), .001) * sign(p);
}
float solid(float d) { return 1. - smoothstep(-uPx, uPx, d); }
vec3 page(vec2 p) { return textureLod(uBack, (p - uPlace.xy) / uPlace.zw, uLod).rgb; }
// a soft curve, which lifts dark places and holds bright ones down; then the colours are made richer
vec3 tone(vec3 c, float rich, vec3 curve) {
  c = ((curve.x * c + curve.y) * c + curve.z) * dim;
  return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, rich), 0., 1.);
}
// light on an edge: bright along the top and bottom, dark at the sides
vec3 edge(vec3 c, float d, vec2 n, float bright, float dark) {
  float line = exp(-pow((d + .75) / .55, 2.)), flat_ = n.y * n.y;
  c = mix(c, vec3(1.), line * bright * flat_);
  return c * (1. - line * dark * (1. - flat_));
}
// What is behind the raised lens: the page, and the bar of clear glass, which bends the page at its edge.
// by: moves only the page, not the bar's own edge, so that one colour of it can be looked up apart.
vec3 scene(vec2 p, vec2 by, vec3 soft, float lift, vec2 mid, vec2 half_) {
  float d = box(p - mid, half_);
  if (d > uPx) return page(p + by);
  vec2 n = normal(p - mid, half_);
  float t = clamp(1. + d / 13., 0., 1.);
  vec3 c = tone(mix(soft, page(p + by - n * 30. * (1. - sqrt(max(0., 1. - t * t)))), .34), mix(1.65, 1.85, lift), mix(vec3(-.335, .914, .128), vec3(-.357, .914, .196), lift));
  c += (n.y < 0. ? .055 : .035) * exp(d / 4.) * n.y * n.y;
  return mix(page(p + by), edge(c, d, n, .2, .38), solid(d));
}
// how much of an icon or a name is here; the bar grows, and the tab under the lens grows more
float names(vec2 p, float grown, float zoom, float near) {
  vec2 mid = uSize * .5, q = mid + (p - mid) / grown;
  float tab = clamp(floor((q.x - ${SIDE}.) / ${TAB}.), 0., uSize.x), c = ${SIDE}. + ${TAB}. * (tab + .5);
  // near the lens's middle only: between two tabs nothing is enlarged
  float s = 1. + zoom * max(0., 1. - abs(near - c) / ${TAB / 2}.);
  q = vec2(c, mid.y) + (q - vec2(c, mid.y)) / s;
  vec2 u = q / uSize;
  return any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.))) ? 0. : texture(uNames, u).a;
}
void main() {
  float lift = clamp(uLens.w, 0., 1.), grown = 1. + ${(BAR_GROW - 1).toFixed(3)} * uLens.w;
  vec2 mid = uSize * .5, half_ = mid * grown, at = vec2(mid.x + (uLens.x - mid.x) * grown, mid.y), h = uLens.yz, q = v - at;
  float db = box(v - mid, half_), d = box(q, h), lens = solid(d), bar = solid(db), cover = max(bar, lens * step(.004, lift));
  float shade = max(exp(-max(box(v - mid - vec2(0., 3.), half_), 0.) / 6.) * .045, exp(-max(box(q - vec2(0., 4.), h), 0.) / 6.) * .13 * lift);
  // gone before the drawing ends
  vec2 left_ = ${AROUND} - max(-v, v - uSize); shade *= smoothstep(1., 16., left_.x) * smoothstep(1., 10., left_.y);
  if (cover <= 0.) { o = vec4(0., 0., 0., shade); return; }
  vec3 soft = texture(uGlow, vec2(0., 1.) + vec2(1., -1.) * (v + ${AROUND}) / (uSize + 2. * ${AROUND})).rgb, c = scene(v, vec2(0.), soft, lift, mid, half_);
  c = mix(c, vec3(1.), names(v, grown, 0., uLens.x));
  if (lens > 0.) {
    vec2 n = normal(q, h);
    float deep = -d, t = clamp(1. - deep / 19., 0., 1.), k = 9.5 * t * t * lift;
    // The page is seen a little smaller, and drawn in from outside at the rim. Names are drawn out to the rim instead.
    vec2 look = at + q * mix(vec2(1.), vec2(1.03, 1.05), lift) + n * 2.4 * smoothstep(0., 4., deep) * (1. - smoothstep(9., 17., deep)) * lift;
    vec2 ink = v - n * k, split = vec2(4., 3.6) * lift * (1. - smoothstep(3., 12., deep));
    vec3 body = vec3(0.), hold = vec3(0.);
    if (split.x < .05) { body = scene(look, vec2(0.), soft, lift, mid, half_); hold = vec3(names(ink, grown, ${(ZOOM / BAR_GROW - 1).toFixed(3)} * lift, uLens.x)); }
    else {
      // Red, green and blue part ways at the rim. Seven looks from red to blue, each counted for the colours near it, so that
      // a colour runs out instead of standing there as a second icon.
      vec3 sum = vec3(0.);
      for (int i = 0; i < 7; i++) {
        float f = float(i) / 6.; vec2 by = split * (1. - 2. * f);
        vec3 w = max(vec3(0.), 1. - abs(vec3(f) - vec3(.15, .5, .85)) * 2.2);
        body += w * scene(look + by * .1, by * .6, soft, lift, mid, half_);
        hold += w * names(ink + by, grown, ${(ZOOM / BAR_GROW - 1).toFixed(3)} * lift, uLens.x); sum += w;
      }
      body /= sum; hold /= sum;
    }
    body *= 1. - .05 * smoothstep(9., 2., deep) * lift;
    body = mix(tone(soft, 2.35, vec3(-.292, .795, .042)), body, lift);
    // the selected blue takes on some of the light behind it
    vec3 blue = clamp(mix(vec3(.047, .616, 1.), vec3(.02, .6, .98), lift) + dot(body, vec3(.2126, .7152, .0722)) * mix(.68, .59, lift), 0., 1.);
    body = body * (1. - hold) + blue * hold;
    body = mix(body, edge(body, d, n, .3, .5), lift);
    c = mix(c, body, lens);
  }
  o = vec4(c * cover, cover + (1. - cover) * shade);
}`;

function build(gl: WebGL2RenderingContext, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Null where there is no WebGL2: the bar is then the stylesheet's, frosted, and nothing bends. */
export function drawLens(canvas: HTMLCanvasElement, tabs: number, lost: () => void): LensDrawing | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false }), program = gl && build(gl, FRAGMENT), small = gl && build(gl, GLOW);
  if (!gl || !program || !small) return null;
  const width = barWidth(tabs), scale = dots();
  canvas.width = Math.round((width + 2 * ROOM.x) * scale); canvas.height = Math.round((HEIGHT + 2 * ROOM.y) * scale);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const places = (of: WebGLProgram) => Object.fromEntries(['uSize', 'uLens', 'uPlace', 'uPx', 'uLod', 'uTexel', 'uBack', 'uNames', 'uGlow'].map((n) => [n, gl.getUniformLocation(of, n)]));
  const at = places(program), it = places(small);
  gl.useProgram(small);
  gl.uniform2f(it.uSize!, width, HEIGHT);
  gl.uniform1i(it.uBack!, 0);
  gl.useProgram(program);
  gl.uniform2f(at.uSize!, width, HEIGHT);
  gl.uniform1f(at.uPx!, 0.6 / scale + 0.1);
  for (const [i, name] of ['uBack', 'uNames', 'uGlow'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(at[name]!, i);
  }
  const glowW = Math.ceil((width + 2 * ROOM.x) / SMALL), glowH = Math.ceil((HEIGHT + 2 * ROOM.y) / SMALL), into = gl.createFramebuffer();
  // the glow's texture is the active one still
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, glowW, glowH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, into);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture, 0);
  const hand = (unit: number, picture: TexImageSource, premultiply: boolean) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  let shown: TexImageSource | null = null, version = -1, texels = 1, glowOf = '';
  const onLost = (e: Event) => { e.preventDefault(); lost(); };
  canvas.addEventListener('webglcontextlost', onLost);
  return {
    names: (picture) => hand(1, picture, true),
    draw(lens, back, bar) {
      // handed over at once, not at the first touch
      if (back.picture !== shown || back.version !== version) {
        hand(0, back.picture, false);
        shown = back.picture; version = back.version;
        const p = back.picture as { naturalWidth?: number; width?: number };
        texels = p.naturalWidth || p.width || 1;
      }
      const x = back.left - bar.left, y = back.top - bar.top, dense = texels / back.width, now = [x, y, back.width, back.height, version].join();
      if (now !== glowOf) {
        glowOf = now;
        gl.useProgram(small);
        gl.bindFramebuffer(gl.FRAMEBUFFER, into);
        gl.viewport(0, 0, glowW, glowH);
        gl.uniform4f(it.uPlace!, x, y, back.width, back.height);
        gl.uniform1f(it.uTexel!, dense);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.useProgram(program);
        gl.uniform4f(at.uPlace!, x, y, back.width, back.height);
        gl.uniform1f(at.uTexel!, dense);
        gl.uniform1f(at.uLod!, Math.max(0, Math.log2(dense / scale)));
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4f(at.uLens!, lens.x, lens.halfW, lens.halfH, lens.lift);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    stop() {
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); // iPhones allow few of these at once
    },
  };
}
