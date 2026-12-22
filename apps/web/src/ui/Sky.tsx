/**
 * Phase 27 (Daybreak): the sky behind every screen, four soft colours on two slowly drifting layers, and stars where the app is dark.
 * Soft-edged gradients moved by transform only (no blur filter), so phones can draw it cheaply; still with reduced motion.
 */
export function Sky() {
  return <div className="sky" aria-hidden><i /><i /><b /></div>;
}
