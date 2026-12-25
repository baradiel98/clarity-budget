import { acquireProjectionNode, animateLayout, flushLayoutSnapshots } from 'motion/react';
import { SETTLE } from './springs';

/**
 * Phase 57 (owner: "siblings slide to their new positions … no layout jumps anywhere"). When a part of a screen grows, shrinks or
 * goes, everything around it is moved by Motion's layout animation: what comes after it slides, and a card around it grows or
 * shrinks without stretching what is in it. Only transforms move. Motion is told which elements by an attribute, so the pages
 * themselves need nothing; it starts from where things are on the screen, so a second change half-way turns the first one round.
 */
const EDGE = '.main-inner, .sheet, .overlay, .skymenu, .entry, #root, body'; // nothing outside these is moved
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Held { release: () => void; css: readonly [string, string, string, string] | null }
const held = new Map<HTMLElement, Held>();
let runs = 0;

/** A box that can be seen (a card, a dialog) or that cuts off what is in it: it changes size itself. */
function drawn(el: HTMLElement): boolean {
  const c = getComputedStyle(el);
  return c.display !== 'contents' && (c.backgroundImage !== 'none' || c.boxShadow !== 'none' || c.overflowY !== 'visible' || !/^rgba\(.*, 0\)$|^transparent$/.test(c.backgroundColor) || parseFloat(c.borderTopWidth) > 0);
}

/** All of them are read first and only then marked: reading between the marks would lay the page out again for each one. */
function hold(found: readonly (readonly [Element, 'position' | 'true'])[]) {
  const seen = found.flatMap(([el, how]) => {
    if (!(el instanceof HTMLElement) || el.hidden || !el.offsetHeight || !el.checkVisibility()) return [];
    const c = getComputedStyle(el), own = 'moving' in el.dataset; // a row of ours fades and slides by itself: Motion keeps its style
    const trails = !own && /transform|all/.test(c.transitionProperty) && !/^0s(, 0s)*$/.test(c.transitionDuration);
    const corner = how === 'true' && c.borderTopLeftRadius === c.borderBottomLeftRadius && /^\d.*px$/.test(c.borderTopLeftRadius) ? c.borderTopLeftRadius : '';
    return [{ el, how, own, trails, corner }];
  });
  for (const { el, how, own, trails, corner } of seen) {
    if (how === 'true' || !el.dataset.layout) el.dataset.layout = how;
    if (held.has(el)) continue;
    const s = el.style, css = own ? null : [s.transform, s.transformOrigin, s.borderRadius, s.transition] as const;
    if (trails) s.transition = 'none'; // or the browser would trail behind every step
    let [node, release] = acquireProjectionNode(el);
    const drawnBy = node.options.visualElement;
    if (drawnBy?.projection === node && !node.options.layout && !node.options.layoutId) { // React's own node knows nothing of the plain cards around or in it: text would be stretched with them
      release(); node.unmount(); drawnBy.projection = undefined;
      [node, release] = acquireProjectionNode(el);
    }
    if (corner) node.latestValues.borderRadius = corner; // so its corners stay round
    held.set(el, { release, css });
  }
}

/** Everything that may have to move when what is inside `box` changes; the outer ones first, as Motion builds its tree. */
function around(box: HTMLElement) {
  const found: (readonly [Element, 'position' | 'true'])[] = [];
  let from: Element | null = null;
  for (let el: HTMLElement | null = box; el; from = el, el = el.parentElement) {
    const edge = el.matches(EDGE), card = !edge && drawn(el);
    const kids: (readonly [Element, 'position'])[] = [];
    let after = from === null || card;
    for (const kid of el.children) { if (after && (kid !== from || card)) kids.push([kid, 'position']); if (kid === from) after = true; }
    found.unshift(...(card ? [[el, 'true'] as const] : []), ...kids);
    if (edge) break;
  }
  hold(found);
}

/** Call it just before the page changes; what it returns, right after. */
export function beforeMove(box: HTMLElement | null): (() => void) | null {
  if (!box?.isConnected || still()) return null;
  around(box);
  const run = ++runs;
  let changed!: () => void;
  const moves = animateLayout(document.body, () => new Promise<void>((r) => { changed = r; }), SETTLE);
  flushLayoutSnapshots();
  void moves.then((all) => all.finished).catch(() => undefined).then(() => { if (run === runs) letGo(); });
  return () => { if (box.isConnected) around(box); changed(); };
}

function letGo() {
  for (const [el, { release, css }] of held) {
    release();
    delete el.dataset.layout;
    if (css) [el.style.transform, el.style.transformOrigin, el.style.borderRadius, el.style.transition] = css;
  }
  held.clear();
}

/** `<details>` everywhere: the browser opens it in one step, so it is opened here instead, with the same movement. */
export function installDetails() {
  document.addEventListener('click', (e) => {
    const sum = (e.target as Element).closest?.('summary'), box = sum?.parentElement;
    if (e.defaultPrevented || !(box instanceof HTMLDetailsElement) || (e.target as Element).closest('a, button, input, select, label')) return;
    e.preventDefault();
    const end = beforeMove(box);
    box.open = !box.open;
    end?.();
  });
}
