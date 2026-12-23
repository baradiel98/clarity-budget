import type { ReactNode } from 'react';

/** Phase 44: the entry's sun (the moon in dark), with what the page is about inside it. Styles in entry.css. */
export function Orb({ className = '', children }: { className?: string; children?: ReactNode }) {
  return <div className={`orb ${className}`}><i aria-hidden /><i aria-hidden /><i aria-hidden /><i aria-hidden />{children !== undefined && <div className="orb-in">{children}</div>}</div>;
}
