/**
 * Phase 65 (review L16): why the control named by `aria-describedby={id}` is off, beside it. With `keep`, its line stays
 * (empty) once the control works, so that nothing jumps while someone types.
 */
export function OffNote({ id, on, keep, children }: { id: string; on: boolean; keep?: boolean; children: string }) {
  if (!on && !keep) return null;
  return <p className="off-note" {...(on ? { id, 'data-testid': id } : { 'aria-hidden': true, style: { visibility: 'hidden' } })}>{children}</p>;
}
