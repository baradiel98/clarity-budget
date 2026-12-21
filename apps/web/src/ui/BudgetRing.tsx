import type { CSSProperties } from 'react';
import { CategoryIcon } from './icons';

const R = 27;
const C = 2 * Math.PI * R;

/** How much of a budget is spent, as a ring in the category's colour around its icon. Decorative: the amount and name beside it say the same. */
export function BudgetRing({ pct, icon }: { pct: number; icon: string | undefined }) {
  return (
    <span className="bud-ring" aria-hidden>
      <svg width="64" height="64" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={R} fill="none" stroke="var(--c-surface-pressed)" strokeWidth="5" />
        {pct > 0 && <circle className="bud-arc" cx="32" cy="32" r={R} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 32 32)" style={{ '--len': `${(pct / 100) * C}` } as CSSProperties} />}
      </svg>
      <CategoryIcon name={icon} size={22} />
    </span>
  );
}
