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

const VERTEX = `#version 300 es
in vec2 a; uniform vec2 uSize; out vec2 v;
void main() { v = vec2(a.x, 1. - a.y) * uSize; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;

// Everything is in CSS px from the bar's top left corner.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 uSize; uniform float uNight, uStrength, uPx, uMove;
uniform vec3 uSky[5], uText; uniform vec4 uGlow[4]; uniform vec2 uCore;
uniform vec4 uLens, uName; uniform sampler2D uPage, uNames;
const float REACH = ${REACH}.;

vec3 sky(vec2 p) {
  vec3 c = uSky[0];
  #define GLOW(I, CORE) c = mix(c, uSky[I + 1], uStrength * (1. - clamp((length((p - uGlow[I].xy) / uGlow[I].zw) - CORE) / (1. - CORE), 0., 1.)));
  GLOW(0, .25) GLOW(1, .25) GLOW(2, .30) GLOW(3, .25)
  return c;
}
vec3 behind(vec2 p) {
  vec4 t = texture(uPage, (p + REACH) / (uSize + 2. * REACH));
  return sky(p) * (1. - t.a) + t.rgb;
}
float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec2 slope(vec2 p, vec2 half_, float r) {
  vec2 n = vec2(box(p + vec2(.5, 0.), half_, r) - box(p - vec2(.5, 0.), half_, r), box(p + vec2(0., .5), half_, r) - box(p - vec2(0., .5), half_, r));
  return n / max(length(n), .001);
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
vec4 names(vec2 p) { return texture(uNames, p / uSize) * step(0., p.x) * step(p.x, uSize.x); }

void main() {
  float cover = 1. - smoothstep(-uPx, uPx, box(v - uSize * .5, uSize * .5, uSize.y * .5));
  if (cover <= 0.) { o = vec4(0.); return; }
  vec2 q = v - uLens.xy; float r = min(uLens.w, uLens.z), d = uLens.z > 0. ? box(q, uLens.zw, r) : 1e3;
  vec4 word = names(v);
  vec3 outside = bar(v);
  float fall = 1. - smoothstep(-6., 18., box(q - vec2(1., 7.), uLens.zw - 3., r));
  if (uLens.z > 0.) outside *= 1. - fall * fall * mix(.2, .5, uNight);
  outside = outside * (1. - word.a) + word.rgb;
  vec3 c = outside;
  if (d < uPx) {
    vec2 n = slope(q, uLens.zw, r);
    float t = clamp(1. + d / (r * .72), 0., 1.), reach = pow(clamp(1. + d / (r * .95), 0., 1.), 1.8);
    // at rest only the rim bends; on the move the bend reaches in and takes the icon with it, and the light splits (sideways mostly: the bar is low, and
    // a strong pull upwards smears the icon)
    float k = mix(pow(t, 2.6) * 1.75, reach * .8, uMove) * 26., split = .05 + .15 * uMove;
    vec2 from = uLens.xy + q / 1.06;
    vec3 light = vec3(0.), ink = vec3(0.), hold = vec3(0.), sum = vec3(0.);
    for (int s = 0; s < 7; s++) {
      float f = float(s) / 6.; vec3 w = max(vec3(0.), 1. - abs(vec3(f) - vec3(.14, .5, .86)) * 2.7);
      float by = 1. + split * (f - .5) * 2.;
      vec4 m = names(v - n * vec2(1., .22) * k * mix(.05, 1., uMove) * by);
      light += w * bar(from - n * k * by); ink += w * m.rgb; hold += w * m.a; sum += w;
    }
    light /= sum; ink /= sum; hold /= sum;
    light = readable(light * mix(1.02, 1.2, uNight), .34, .16);
    light = mix(light, vec3(1.), mix(.24, .07, uNight));
    light = light * (1. - hold) + ink;
    // by night the bright line goes out where it would cross the current name (long names on small phones)
    float line = mix(1., smoothstep(0., 3., box(v - uName.xy, uName.zw, 1.)), uNight);
    light = edge(light, n, d, mix(1.1, .9, uNight) * line);
    c = mix(light, outside * .94, smoothstep(-uPx, uPx, d));
  }
  o = vec4(clamp(c, 0., 1.) * cover, cover);
}`;

function build(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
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
const read = new Map<string, [number, number, number]>();
/** Any CSS colour as three shares of 1. */
function rgb(css: string): [number, number, number] {
  let c = read.get(css);
  if (!c) {
    reader ??= pixel();
    if (!reader) return [0, 0, 0];
    reader.fillStyle = '#000'; reader.fillStyle = css; reader.fillRect(0, 0, 1, 1);
    const [r, g, b] = reader.getImageData(0, 0, 1, 1).data;
    c = [r! / 255, g! / 255, b! / 255];
    if (read.size > 60) read.clear();
    read.set(css, c);
  }
  return c;
}

/** Height of the wave drawn in the tiles (`WAVE` in Budget.tsx) at `u` of its 200 units, in its 12 units from the top. */
const crest = (u: number) => 6 - 3 * Math.sin((u / 25) * Math.PI);

/** Draws the bar's glass into `canvas`, which lies under the tabs of `bar`. `lost` is called if the browser takes the drawing away. */
export function attachGlassBar(bar: HTMLElement, canvas: HTMLCanvasElement, lost: () => void): () => void {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  const program = gl && build(gl), page = document.createElement('canvas').getContext('2d'), names = document.createElement('canvas').getContext('2d');
  if (!gl || !program || !page || !names) { lost(); return () => {}; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const at = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name)); return at.get(name) ?? null; };
  ['uPage', 'uNames'].forEach((name, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, value);
    gl.uniform1i(u(name), i);
  });
  const send = (unit: number, from: HTMLCanvasElement) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from); };

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pictures = new Map<string, HTMLImageElement>();
  let until = 0, raf = 0, timer = 0, last = 0, gone = false;
  let lensX: number | null = null, pace = 0, inked = false;

  /** The page's own shapes behind the bar. */
  const layPage = (box: DOMRect, scale: number, night: boolean) => {
    const w = box.width + 2 * REACH, h = box.height + 2 * REACH, W = Math.round(w * scale), H = Math.round(h * scale);
    if (page.canvas.width !== W || page.canvas.height !== H) { page.canvas.width = W; page.canvas.height = H; }
    page.setTransform(1, 0, 0, 1, 0, 0);
    page.clearRect(0, 0, W, H);
    page.setTransform(scale, 0, 0, scale, (REACH - box.left) * scale, (REACH - box.top) * scale); // from here on, in the window's own px
    const near = (r: DOMRect) => r.width > 0 && r.bottom > box.top - REACH && r.top < box.bottom + REACH;
    for (const pane of document.querySelectorAll<HTMLElement>(`${PANES}, ${SHAPES}`)) {
      const r = pane.getBoundingClientRect();
      if (!near(r) || pane.querySelector(':scope > .liquid-tiles')) continue;
      const look = getComputedStyle(pane), glass = look.backgroundImage.match(COLOURS), clear = /^(transparent|rgba\(.*, 0\))$/.test(look.backgroundColor);
      if (clear && !glass) continue; // not a pane of its own
      let tone: string | CanvasGradient = look.backgroundColor;
      if (clear && glass) { tone = page.createLinearGradient(0, r.top, 0, r.bottom); tone.addColorStop(0, glass[0]!); tone.addColorStop(1, glass.at(-1)!); }
      const round = Math.min(parseFloat(look.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
      if (!pane.matches(PANES)) { page.fillStyle = tone; page.beginPath(); page.roundRect(r.left, r.top, r.width, r.height, round); page.fill(); continue; }
      const shade = `rgb(28 25 48 / ${night ? 0.5 : 0.22})`; // the pane's shadow, only outside it
      page.save();
      page.beginPath(); page.rect(box.left - REACH, box.top - REACH, w, h); page.roundRect(r.left, r.top, r.width, r.height, round); page.clip('evenodd');
      page.shadowColor = shade; page.shadowBlur = 20 * scale; page.shadowOffsetY = 10 * scale; page.fillStyle = shade;
      page.beginPath(); page.roundRect(r.left + 6, r.top + 6, r.width - 12, r.height - 12, round); page.fill();
      page.restore();
      page.save();
      page.beginPath(); page.roundRect(r.left, r.top, r.width, r.height, round); page.clip();
      page.fillStyle = tone; page.fillRect(r.left, r.top, r.width, r.height);
      const liquid = pane.querySelector<HTMLElement>(':scope > .liquid');
      if (liquid) {
        const l = liquid.getBoundingClientRect(), deep = getComputedStyle(pane).getPropertyValue('--lq').trim();
        const [fr, back] = liquid.querySelectorAll('svg'), top = fr ? getComputedStyle(fr).fill : deep;
        const wave = (el: SVGElement, alpha: number) => {
          const s = el.getBoundingClientRect();
          page.globalAlpha = alpha; page.fillStyle = top;
          page.beginPath(); page.moveTo(r.left, s.bottom + 1);
          for (let x = r.left; x <= r.right + 3; x += 3) page.lineTo(x, s.top + (s.height * crest(((x - s.left) / s.width) * 200)) / 12);
          page.lineTo(r.right, s.bottom + 1); page.fill(); page.globalAlpha = 1;
        };
        if (back) wave(back, 0.45);
        const fill = page.createLinearGradient(0, l.top, 0, l.bottom);
        fill.addColorStop(0, top); fill.addColorStop(1, deep || top);
        page.fillStyle = fill; page.fillRect(r.left, l.top, r.width, r.bottom - l.top); // without the tile's own thin strips: bent once more they become loose lines behind the names
        if (fr) wave(fr, 1);
      }
      page.restore();
    }
    send(0, page.canvas);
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
  /** The tabs' icons and names, for the lens to bend while it moves. False until every icon is ready. */
  const layNames = (box: DOMRect, scale: number, W: number, H: number): boolean => {
    if (names.canvas.width !== W || names.canvas.height !== H) { names.canvas.width = W; names.canvas.height = H; }
    names.setTransform(1, 0, 0, 1, 0, 0);
    names.clearRect(0, 0, W, H);
    names.setTransform(scale, 0, 0, scale, 0, 0);
    let ready = true;
    for (const tab of bar.querySelectorAll<HTMLElement>('.tab')) {
      const svg = tab.querySelector('svg'), label = tab.querySelector<HTMLElement>('.tab-label');
      if (svg) {
        const r = svg.getBoundingClientRect(), img = picture(svg, getComputedStyle(svg).color);
        if (img.complete && img.naturalWidth) names.drawImage(img, r.left - box.left, r.top - box.top, r.width, r.height); else ready = false;
      }
      if (label) {
        const st = getComputedStyle(label), range = document.createRange();
        range.selectNodeContents(label);
        const r = range.getBoundingClientRect();
        names.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; names.fillStyle = st.color; names.textBaseline = 'alphabetic';
        names.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
        const text = label.textContent ?? '', m = names.measureText(text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
        names.fillText(text, r.left - box.left, r.top - box.top + (r.height - up - down) / 2 + up);
      }
    }
    return ready;
  };
  const noNames = () => { names.canvas.width = names.canvas.height = 1; send(1, names.canvas); };
  noNames();

  const draw = (now: number) => {
    const box = bar.getBoundingClientRect();
    if (!box.width || box.top > innerHeight || gl.isContextLost()) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - last) / 1000)); last = now;
    const scale = Math.min(3, devicePixelRatio || 1), W = Math.round(box.width * scale), H = Math.round(box.height * scale);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    const root = getComputedStyle(document.documentElement), token = (name: string) => root.getPropertyValue(name).trim();
    const night = Number(token('--night') || 0) > 0.5, sky = document.querySelector<HTMLElement>('.sky');
    layPage(box, scale, night);

    // the lens, and how fast it is going
    const lens = bar.querySelector<HTMLElement>('.tab-lens')?.getBoundingClientRect();
    const x = lens ? lens.left - box.left + lens.width / 2 : null;
    const speed = x === null || lensX === null || still.matches ? 0 : Math.min(1, Math.abs(x - lensX) / dt / 520);
    pace += (speed - pace) * (1 - Math.exp(-dt / (speed > pace ? 0.03 : 0.16)));
    if (pace < 0.01) pace = 0; else until = Math.max(until, now + 80);
    lensX = x;
    const moving = pace > 0 || bar.classList.contains('dragging');
    const pictured = moving && !still.matches && layNames(box, scale, W, H);
    if (pictured) send(1, names.canvas); else if (inked) noNames();
    if (pictured !== inked) { inked = pictured; bar.toggleAttribute('data-pictured', pictured); }

    // Daybreak's two layers where they are now: each glow's middle, its size, as daybreak.css has them
    const layers = [...(sky?.querySelectorAll<HTMLElement>(':scope > i') ?? [])].map((i) => i.getBoundingClientRect());
    const glow = (r: DOMRect | undefined, cx: number, cy: number, rx: number, ry: number) => (r ? [r.left - box.left + r.width * cx, r.top - box.top + r.height * cy, r.width * rx, r.height * ry] : [-9e3, -9e3, 1, 1]);
    gl.uniform2f(u('uSize'), box.width, box.height);
    gl.uniform1f(u('uPx'), 0.6 / scale + 0.1);
    gl.uniform1f(u('uNight'), night ? 1 : 0);
    gl.uniform1f(u('uMove'), pace);
    gl.uniform1f(u('uStrength'), sky ? Number(getComputedStyle(sky).opacity) : 0);
    gl.uniform3fv(u('uSky'), [token('--c-bg'), token('--sky-1'), token('--sky-2'), token('--sky-3'), token('--sky-4')].flatMap(rgb));
    gl.uniform4fv(u('uGlow'), [...glow(layers[0], 0.6143, 0.4182, 0.3571, 0.4), ...glow(layers[0], 0.3429, 0.5727, 0.3333, 0.3727), ...glow(layers[1], 0.5029, 0.53, 0.4857, 0.45), ...glow(layers[1], 0.5886, 0.3, 0.2857, 0.28)]);
    gl.uniform4fv(u('uLens'), lens ? [x!, lens.top - box.top + lens.height / 2, lens.width / 2, lens.height / 2] : [0, 0, 0, 0]);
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

  const onScroll = () => wake(220), onMove = () => wake(700), onLost = (e: Event) => { e.preventDefault(); lost(); };
  const onShow = () => { if (!document.hidden) wake(); }, onTheme = () => { read.clear(); wake(400); };
  const size = new ResizeObserver(() => wake());
  size.observe(bar); size.observe(document.body);
  const looks = new MutationObserver(onTheme);
  looks.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look', 'data-dark-style'] });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  window.addEventListener('scroll', onScroll, { passive: true });
  for (const e of ['transitionrun', 'transitionend', 'pointerdown', 'pointermove', 'pointerup'] as const) bar.parentElement!.addEventListener(e, onMove, { passive: true });
  document.addEventListener('visibilitychange', onShow);
  dark.addEventListener('change', onTheme);
  still.addEventListener('change', onTheme);
  canvas.addEventListener('webglcontextlost', onLost);
  wake(2600); // the tiles are filling
  return () => {
    gone = true;
    cancelAnimationFrame(raf); clearTimeout(timer);
    size.disconnect(); looks.disconnect();
    window.removeEventListener('scroll', onScroll);
    for (const e of ['transitionrun', 'transitionend', 'pointerdown', 'pointermove', 'pointerup'] as const) bar.parentElement?.removeEventListener(e, onMove);
    document.removeEventListener('visibilitychange', onShow);
    dark.removeEventListener('change', onTheme);
    still.removeEventListener('change', onTheme);
    canvas.removeEventListener('webglcontextlost', onLost);
    bar.removeAttribute('data-pictured');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // iPhones allow few of these at once
  };
}
