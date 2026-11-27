import type { ReactNode } from 'react';

/**
 * Phase 10C: a screen's header on the brand surface: its title, its controls and its one headline figure (children).
 * Replaces `.page-head` on screens redesigned in the new direction; the page's only <h1>.
 */
export function PageHero({ title, actions, children, label }: { title: string; actions?: ReactNode; children?: ReactNode; label?: string }) {
  return (
    <header className="hero-band" aria-label={label}>
      <div className="hero-top">
        <h1>{title}</h1>
        {actions && <div className="hero-actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}
