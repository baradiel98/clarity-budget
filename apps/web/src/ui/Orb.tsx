import type { ReactNode } from 'react';

/** Phase 44: the setup pages' sun (the moon in dark), with what the page is about inside it; Phase 46: Net worth in the ☰ menu. The `<i>` is the disc. Styles in entry.css. */
export function Orb({ className = '', children }: { className?: string; children?: ReactNode }) {
  return <div className={`orb ${className}`}><i aria-hidden />{children !== undefined && <div className="orb-in">{children}</div>}</div>;
}
