/** Phase 55: something is finished: the ring closes, then the tick is drawn (base.css `.done-tick`). At rest it is the icon it replaced. */
export function DoneTick({ size }: { size: number }) {
  return (
    <svg className="done-tick" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-testid="done-tick">
      <circle cx="12" cy="12" r="10" pathLength={1} /><path d="m9 12 2 2 4-4" pathLength={1} />
    </svg>
  );
}
