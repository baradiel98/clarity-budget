import { tr } from '@clarity/shared';

/** 200 units long, 12 high; ui/glassBar.ts draws the same wave. */
const WAVE = 'M0 6Q12.5 0 25 6T50 6T75 6T100 6T125 6T150 6T175 6T200 6V12H0Z';

/** Phase 27: how much of a budget is spent, as liquid in a glass tile (styles: `.liquid` in daybreak.css; it slides up and down in a box as high as the tile; the tile sets --lq, --fill and --k). */
export function Liquid({ pct }: { pct: number }) {
  return (
    <span className="liquid-box">
      <span className="liquid" role="img" aria-label={tr(`${pct}% of budget spent`, `${pct}% del presupuesto gastado`)}>{pct > 0 && pct < 100 && <><svg viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden><path d={WAVE} /></svg><svg className="back" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden><path d={WAVE} /></svg></>}</span>
    </span>
  );
}
