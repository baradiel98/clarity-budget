import { cancelFrame, frame as clock } from 'motion/react';

/**
 * Phase 38: the glass that moves. Where a highlight slides between options (the bottom bar, the switches), it bends the
 * icon and the name under it into its rim and splits them into colour, and lets them go as it settles.
 *
 * - It draws only the options themselves (their icons and names), never the page behind them, so no amount is pictured.
 * - At rest nothing is drawn: the highlight is the stylesheet's own, and the options are the page's own text.
 * - One WebGL2 context for the whole app, made at the first move. Without it, with Reduce Motion, more contrast, reduced
 *   transparency or forced colours, the highlight slides as before.
 */
interface Options {
  /** The options, each with an <svg> icon, a name, or both. */
  items: string;
  /** The highlight that slides. */
  lens: string;
  /** The attribute value that marks the chosen option. */
  chosen: string;
}
type Rgb = [number, number, number];
interface Colours { icon: Rgb; text: Rgb; iconOn: Rgb; textOn: Rgb; body: Rgb }

const QUIET = '(prefers-reduced-motion: reduce), (prefers-contrast: more), (prefers-reduced-transparency: reduce), (forced-colors: active)';
const UNIFORMS = ['uSize', 'uLens', 'uK', 'uIcon', 'uText', 'uIconOn', 'uTextOn', 'uBody', 'uDrift', 'uNames'] as const;

const VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize; out vec2 v;
void main() { v = vec2(a.x, 1. - a.y) * uSize; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

// Everything is in CSS pixels. The picture holds the icons in red and the names in green; the colours are laid on here.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uPic; uniform vec2 uSize; uniform vec4 uLens; uniform float uK, uDrift, uNames;
uniform vec3 uIcon, uText, uIconOn, uTextOn, uBody;
float edge(vec2 p) { float r = uLens.w; vec2 q = abs(p) - uLens.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 pic(vec2 p) { return texture(uPic, p / uSize).rg; }
vec4 laid(vec3 i, vec3 t, vec3 b, vec3 ci, vec3 ct) {
  vec3 c = mix(mix(b, i, ci), t, ct), cover = 1. - (1. - ci) * (1. - ct);
  float a = max(cover.r, max(cover.g, cover.b));
  return vec4(clamp(c - b * (1. - a), 0., 1.), a);
}
void main() {
  vec2 p = v - uLens.xy; float d = edge(p);
  vec2 c = pic(v); vec4 outside = laid(uIcon, uText, uBody, vec3(c.r), vec3(c.g));
  if (d > 1.) { o = outside; return; }
  vec2 n = vec2(edge(p + vec2(.5, 0.)) - edge(p - vec2(.5, 0.)), edge(p + vec2(0., .5)) - edge(p - vec2(0., .5)));
  n /= max(length(n), .001);
  float depth = uLens.w * .62, t = clamp(1. + d / depth, 0., 1.);
  float bend = t * t * uLens.w * .95 * uK;
  vec3 ci = vec3(0.), ct = vec3(0.), sum = vec3(0.);
  for (int k = 0; k < 11; k++) {
    float s = float(k) / 10.;
    vec3 w = max(vec3(0.), 1. - abs(vec3(s) - vec3(.16, .5, .84)) * vec3(2.9));
    vec2 q = n * bend * (.72 + .62 * s) + vec2(uDrift * (s - .5) * uK * t, 0.);
    // a name under an icon bends less, so it can be read all the way
    ci += w * pic(uLens.xy + p - q).r; ct += w * pic(uLens.xy + p - q * uNames).g; sum += w;
  }
  vec4 inside = laid(uIconOn, uTextOn, uBody, ci / sum, ct / sum);
  o = mix(inside, outside, smoothstep(-.6, .6, d));
}`;

interface Renderer {
  canvas: HTMLCanvasElement;
  draw: (pic: HTMLCanvasElement, w: number, h: number, scale: number, lens: [number, number, number, number], k: number, drift: number, names: number, c: Colours) => boolean;
}
let renderer: Renderer | null | undefined;

function makeRenderer(): Renderer | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, value);
  const at = Object.fromEntries(UNIFORMS.map((u) => [u, gl.getUniformLocation(program, u)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  // a lost context is not brought back: the highlight slides as the stylesheet has it, until the page is opened again
  canvas.addEventListener('webglcontextlost', () => { renderer = null; });
  return {
    canvas,
    draw(pic, w, h, scale, lens, k, drift, names, c) {
      if (gl.isContextLost()) return false;
      const W = Math.round(w * scale), H = Math.round(h * scale);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
      gl.uniform2f(at.uSize, w, h);
      gl.uniform4f(at.uLens, ...lens);
      gl.uniform1f(at.uK, k);
      gl.uniform1f(at.uDrift, drift);
      gl.uniform1f(at.uNames, names);
      gl.uniform3f(at.uIcon, ...c.icon); gl.uniform3f(at.uText, ...c.text); gl.uniform3f(at.uIconOn, ...c.iconOn); gl.uniform3f(at.uTextOn, ...c.textOn); gl.uniform3f(at.uBody, ...c.body);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
  };
}

/** Any CSS colour as three shares of 1 (its opacity is left out: the options' colours are solid). */
let ink: CanvasRenderingContext2D | null = null;
function rgb(colour: string): Rgb {
  ink ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!ink) return [0, 0, 0];
  ink.clearRect(0, 0, 1, 1);
  ink.fillStyle = colour;
  ink.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ink.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/** The icon as a picture in pure red; made ahead, since a picture takes a moment to load. */
const icons = new Map<string, HTMLImageElement>();
function iconOf(svg: SVGSVGElement): HTMLImageElement {
  const key = svg.innerHTML + (svg.getAttribute('stroke-width') ?? '') + (svg.getAttribute('fill') ?? '');
  let img = icons.get(key);
  if (!img) {
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.removeAttribute('class');
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', '96'); copy.setAttribute('height', '96'); // drawn small, so sharp on every screen
    copy.setAttribute('color', '#f00');
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
    icons.set(key, img);
  }
  return img;
}

export function attachLensGlass(root: HTMLElement, canvas: HTMLCanvasElement, { items, lens: lensAt, chosen }: Options): () => void {
  const quiet = matchMedia(QUIET);
  const out = canvas.getContext('2d');
  const pic = document.createElement('canvas');
  const paint = pic.getContext('2d');
  if (!out || !paint) return () => undefined;
  let colours: Colours | null = null;
  let on = false, last = 0, stillFor = 0, k = 0, before: number | null = null;

  const all = () => [...root.querySelectorAll<HTMLElement>(items)];
  /** Read while nothing moves: during a move the colours are on their way from one to the other. */
  const readColours = () => {
    const list = all(), now = list.find((i) => i.matches(chosen)), off = list.find((i) => !i.matches(chosen));
    if (!now || !off || on) return;
    const of = (el: Element | null, or: HTMLElement) => rgb(getComputedStyle(el ?? or).color);
    colours = { icon: of(off.querySelector('svg'), off), text: of(off.querySelector('span'), off), iconOn: of(now.querySelector('svg'), now), textOn: of(now.querySelector('span'), now), body: rgb(getComputedStyle(root).getPropertyValue('--lens-body').trim() || '#fff') };
    list.forEach((i) => { const svg = i.querySelector('svg'); if (svg) iconOf(svg); });
  };

  const picture = (box: DOMRect, scale: number) => {
    const W = Math.round(box.width * scale), H = Math.round(box.height * scale);
    if (pic.width !== W || pic.height !== H) { pic.width = W; pic.height = H; }
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.globalCompositeOperation = 'source-over';
    paint.fillStyle = '#000';
    paint.fillRect(0, 0, W, H);
    paint.setTransform(scale, 0, 0, scale, 0, 0);
    paint.globalCompositeOperation = 'lighter';
    paint.fillStyle = '#0f0';
    paint.textBaseline = 'alphabetic';
    for (const item of all()) {
      const svg = item.querySelector('svg');
      if (svg) {
        const img = iconOf(svg), r = svg.getBoundingClientRect();
        if (!img.complete || !img.naturalWidth) return false;
        paint.drawImage(img, r.left - box.left, r.top - box.top, r.width, r.height);
      }
      const walk = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const text = node.textContent?.trim();
        if (!text) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect(), st = getComputedStyle(node.parentElement!);
        paint.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
        paint.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
        const m = paint.measureText(text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
        paint.fillText(text, r.left - box.left, r.top - box.top + (r.height - up - down) / 2 + up);
      }
    }
    return true;
  };

  const rest = () => {
    cancelFrame(frame);
    on = false; k = 0; before = null; stillFor = 0;
    delete root.dataset.glassLens;
    out.clearRect(0, 0, canvas.width, canvas.height);
    paint.clearRect(0, 0, pic.width, pic.height);
  };
  // run by Motion's own clock, after it has moved the switches' highlight: otherwise the glass is a frame behind it
  const frame = () => {
    const now = performance.now();
    const lens = root.querySelector<HTMLElement>(lensAt);
    const box = canvas.getBoundingClientRect();
    if (!lens || !colours || !box.width || quiet.matches || document.hidden) { rest(); return; }
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const r = lens.getBoundingClientRect(), x = r.left - box.left + r.width / 2;
    const speed = before === null ? 0 : (x - before) / dt;
    before = x;
    const held = root.classList.contains('dragging');
    stillFor = Math.abs(speed) > 12 ? 0 : stillFor + dt;
    // it takes hold at once and lets go slowly, so the icon eases back as the glass settles
    const to = Math.abs(speed) > 12 ? 1 : held ? 0.55 : 0;
    k += (to - k) * (1 - Math.exp(-dt / (to > k ? 0.028 : 0.11)));
    if (stillFor > 0.12 && k < 0.02 && !held) { rest(); readColours(); return; }
    if (k < 0.01) return;
    if (renderer === undefined) { try { renderer = makeRenderer(); } catch { renderer = null; } }
    const scale = Math.min(3, window.devicePixelRatio || 1);
    if (!renderer || !picture(box, scale)) { rest(); return; }
    const half = Math.min(r.width, r.height) / 2;
    if (!renderer.draw(pic, box.width, box.height, scale, [x, r.top - box.top + r.height / 2, r.width / 2, half], k, Math.max(-14, Math.min(14, speed / 90)), root.querySelector('svg') ? 0.3 : 0.85, colours)) { rest(); return; }
    const W = renderer.canvas.width, H = renderer.canvas.height;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    out.clearRect(0, 0, W, H);
    out.drawImage(renderer.canvas, 0, 0);
    root.dataset.glassLens = '';
  };
  const start = () => {
    if (on || quiet.matches || renderer === null) return;
    last = performance.now(); stillFor = 0; before = null;
    on = true;
    clock.postRender(frame, true);
  };

  // the choice changed, or the highlight is being moved: watch it until it is still
  const seen = new MutationObserver(start);
  seen.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'aria-pressed', 'class'] });
  const themed = new MutationObserver(() => window.setTimeout(readColours, 400));
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look', 'data-dark-style', 'lang'] });
  root.addEventListener('pointerdown', readColours, { passive: true });
  const first = window.setTimeout(readColours, 300);
  return () => { seen.disconnect(); themed.disconnect(); root.removeEventListener('pointerdown', readColours); clearTimeout(first); rest(); };
}
