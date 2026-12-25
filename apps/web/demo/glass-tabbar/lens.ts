/**
 * The raised lens, drawn with WebGL2 so that it bends what is behind it in Safari too.
 *
 * A browser does not let a page read what is painted under an element. So whoever puts the bar on a page also says what is
 * behind it: a picture and where it lies (`Backdrop`). At rest nothing is drawn here; the stylesheet's frosted bar is all there is.
 */
import { HEIGHT, ZOOM, barWidth } from './feel';

/** What lies behind the bar. `picture` is handed to the graphics chip again only when `version` changes. */
export interface Backdrop {
  picture: TexImageSource;
  version: number;
  /** Where the picture is in the window (px). */
  left: number; top: number; width: number; height: number;
}
export interface Lens { x: number; halfW: number; halfH: number; lift: number }
export interface LensDrawing {
  /** The tabs' icons and names in the selected colour, as they stand in the bar: `scale` dots per px. */
  names(picture: HTMLCanvasElement): void;
  /** Draws one frame. `bar`: the bar's left top corner in the window. `null`: wipes it. */
  draw(lens: Lens | null, backdrop: Backdrop | null, bar: { left: number; top: number }): void;
  stop(): void;
}

/** Room around the bar for the lens and its shadow (px). glass.css has the same number. */
export const ROOM = 30;

const VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize; out vec2 v;
void main() { v = vec2(a.x, 1. - a.y) * (uSize + ${2 * ROOM}.) - ${ROOM}.; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

// Places are px from the bar's left top corner. Colours are premultiplied.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 uSize; uniform vec4 uLens, uPlace; uniform float uPx, uTexel; uniform sampler2D uBack, uNames;
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// the way out of the shape, at right angles to its edge
vec2 normal(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - h + r, n = min(q.x, q.y) > 0. ? q : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
  return n / max(length(n), .001) * sign(p);
}
float solid(float d) { return 1. - smoothstep(-uPx, uPx, d); }
// the page behind, softened over about \`soft\` px
vec3 back(vec2 p, float soft, int looks) {
  vec2 t = (p - uPlace.xy) / uPlace.zw;
  if (soft < .3) return textureLod(uBack, t, 0.).rgb;
  // a few looks on a spiral, each at a picture small enough to fill the space between them
  float level = max(0., log2(max(soft * uTexel * (looks > 6 ? .55 : .9), 1e-3))); vec3 sum = vec3(0.); float all = 0.;
  for (int i = 0; i < looks; i++) {
    float f = (float(i) + .5) / float(looks), turn = float(i) * 2.39996, w = 1.15 - f;
    sum += w * textureLod(uBack, t + vec2(cos(turn), sin(turn)) * sqrt(f) * soft * 1.5 / uPlace.zw, level).rgb; all += w;
  }
  return sum / all;
}
// the page seen through the lens: over the bar a thin rest of its frost is left, outside it is clear
vec3 seen(vec2 p, float lift, int looks) {
  float in_ = solid(box(p - uSize * .5, uSize * .5, uSize.y * .5));
  vec3 c = back(p, mix(0., mix(9., 3.6, lift), in_), looks);
  float g = dot(c, vec3(.2126, .7152, .0722));
  vec3 f = mix(vec3(g), c, 1.35) * mix(.78, .84, lift);
  return mix(c, mix(f, vec3(.075, .11, .15), mix(.5, .34, lift)), in_);
}
vec4 names(vec2 p) { vec2 t = p / uSize; return any(lessThan(t, vec2(0.))) || any(greaterThan(t, vec2(1.))) ? vec4(0.) : texture(uNames, t); }
void main() {
  float lift = clamp(uLens.w, 0., 1.), r = min(uLens.y, uLens.z); vec2 h = uLens.yz, q = v - vec2(uLens.x, uSize.y * .5);
  float d = box(q, h, r), show = smoothstep(0., .22, uLens.w);
  float shade = exp(-max(box(q - vec2(0., 5.), h - 2., r - 2.), 0.) / 6.) * .26 * lift;
  if (d > uPx) { o = vec4(0., 0., 0., shade * show); return; }

  vec2 n = normal(q, h, r), middle = vec2(uLens.x, uSize.y * .5);
  // The rim is as thick glass: flat in the middle, ever steeper towards the edge. k is how far it bends, along the normal.
  float band = 18., t = clamp(1. + d / band, 0., 1.), k = 34. * (1. - sqrt(max(0., 1. - t * t))) * lift;
  float zoom = 1. + ${(ZOOM - 1).toFixed(2)} * lift, wide = 1. + .07 * lift;
  vec3 body = vec3(0.), ink = vec3(0.), hold = vec3(0.);
  if (k < .35) {
    body = seen(middle + q / wide, lift, 9); vec4 m = names(middle + q / zoom); ink = m.rgb; hold = vec3(m.a);
  } else {
    // Red bends less and blue more: seven looks along the spectrum, each counted for the colours near it.
    vec3 sum = vec3(0.);
    for (int i = 0; i < 7; i++) {
      float f = float(i) / 6., by = 1. + 1.1 * (f - .5);
      vec3 w = max(vec3(0.), 1. - abs(vec3(f) - vec3(.1, .5, .9)) * 2.4);
      body += w * seen(middle + q / wide + n * k * by, lift, 3);
      vec4 m = names(middle + q / zoom + n * k * by * .8); ink += w * m.rgb; hold += w * m.a; sum += w;
    }
    body /= sum; ink /= sum; hold /= sum;
  }
  // a soft shade right behind the names keeps them readable where the page is bright
  vec2 near = (middle + q / zoom) / uSize;
  body *= 1. - .62 * lift * (1. - smoothstep(.3, .9, t)) * smoothstep(0., .42, textureLod(uNames, near, 4.2).a);
  // Light: a line at the top, a fainter one below, a soft inner shade, and a thin dark edge that keeps it apart from a bright page.
  float up = -n.y, inner = exp(-pow((d + 1.9) / 1.05, 2.)), outer = exp(-pow((d + .35) / .6, 2.)), glow = exp(-pow((d + 6.) / 4., 2.));
  body *= 1. - .16 * smoothstep(.45, 1., t) * lift;
  body += glow * .1 * max(up, 0.) * lift;
  vec3 c = body * (1. - hold) + ink;
  c = mix(c, vec3(1.), inner * (.16 + .74 * pow(max(up, 0.), 1.5) + .3 * pow(max(-up, 0.), 2.)) * lift);
  c *= 1. - outer * .42 * lift;
  float a = solid(d) * show;
  o = vec4(clamp(c, 0., 1.) * a, a + (1. - a) * shade * show * (1. - solid(d)));
}`;

function build(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Null where there is no WebGL2: the bar then keeps its frosted look and nothing bends. */
export function drawLens(canvas: HTMLCanvasElement, tabs: number, lost: () => void): LensDrawing | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false }), program = gl && build(gl);
  if (!gl || !program) return null;
  const width = barWidth(tabs), scale = Math.min(3, Math.max(2, devicePixelRatio || 1));
  canvas.width = Math.round((width + 2 * ROOM) * scale); canvas.height = Math.round((HEIGHT + 2 * ROOM) * scale);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(['uSize', 'uLens', 'uPlace', 'uPx', 'uTexel', 'uBack', 'uNames'].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.uniform2f(at.uSize!, width, HEIGHT);
  gl.uniform1f(at.uPx!, 0.6 / scale + 0.1);
  for (const [i, name] of ['uBack', 'uNames'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(at[name]!, i);
  }
  const hand = (unit: number, picture: TexImageSource, premultiply: boolean) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  let shown: TexImageSource | null = null, version = -1, texels = 1, wiped = true;
  const onLost = (e: Event) => { e.preventDefault(); lost(); };
  canvas.addEventListener('webglcontextlost', onLost);
  return {
    names: (picture) => hand(1, picture, true),
    draw(lens, back, bar) {
      // handed over at once, not at the first touch
      if (back && (back.picture !== shown || back.version !== version)) {
        hand(0, back.picture, false);
        shown = back.picture; version = back.version;
        const p = back.picture as { naturalWidth?: number; width?: number };
        texels = p.naturalWidth || p.width || 1;
      }
      if (!lens || !back || lens.lift <= 0.004) {
        if (!wiped) { gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); wiped = true; }
        return;
      }
      wiped = false;
      gl.uniform4f(at.uLens!, lens.x, lens.halfW, lens.halfH, lens.lift);
      gl.uniform4f(at.uPlace!, back.left - bar.left, back.top - bar.top, back.width, back.height);
      gl.uniform1f(at.uTexel!, texels / back.width);
      // only the lens and its shadow
      const px = (v: number) => Math.round(v * scale), room = 22, left = px(lens.x - lens.halfW - room + ROOM), right = px(lens.x + lens.halfW + room + ROOM);
      gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, left), 0, right - left, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    stop() {
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); // iPhones allow few of these at once
    },
  };
}
