/**
 * Phase 21c: chart animations start when the chart scrolls into view, not when the page opens (the native app does the
 * same; apps/mobile/src/ui/motion.ts). A chart that appears below the fold is marked `data-reveal="wait"`, which removes
 * its CSS animations (refresh.css), so it sits complete; as it nears the viewport (within 10 % of its height below the
 * bottom edge) the mark is removed and its animations run from the start, before it is seen.
 *
 * Not marked, so they animate as before: charts on screen when they appear, hidden ones (zero size: they animate when
 * shown), and everything under reduced motion. No paused animations are left behind, so "wait for animations to
 * finish" never waits for a chart nobody scrolled to.
 */
export const REVEAL_SELECTOR = '.gauges, .ring-wrap, .wk-col, .bars, .h12-ring-pic, .meter, .hero-meter, .hbar, .wkb';
const AHEAD = 0.1; // start this far (share of the viewport height) below the bottom edge

export function installReveal(root: HTMLElement = document.body): () => void {
  if (typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.removeAttribute('data-reveal');
      io.unobserve(e.target);
    }
  }, { rootMargin: `0px 0px ${AHEAD * 100}% 0px` });

  const consider = (el: Element) => {
    if (still?.matches || el.hasAttribute('data-reveal')) return;
    const r = el.getBoundingClientRect();
    if (r.height === 0 && r.width === 0) return; // hidden: it animates when shown
    const below = r.top >= window.innerHeight * (1 + AHEAD);
    const above = r.bottom <= 0;
    if (!below && !above) return; // on screen (or about to be): animate now
    el.setAttribute('data-reveal', 'wait');
    io.observe(el);
  };
  const scan = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.matches(REVEAL_SELECTOR)) consider(node);
    node.querySelectorAll(REVEAL_SELECTOR).forEach(consider);
  };

  // added nodes are seen before the browser first styles them, so a waiting chart never starts its animation early
  const mo = new MutationObserver((records) => { for (const rec of records) rec.addedNodes.forEach(scan); });
  mo.observe(root, { childList: true, subtree: true });
  scan(root);
  return () => { mo.disconnect(); io.disconnect(); };
}
