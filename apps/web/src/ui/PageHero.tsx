import type { ReactNode } from 'react';

/**
 * A screen's head and its one headline figure (Phase 10D, direction B): the title and controls on the neutral page
 * head; the figure (children) on the single brand-blue statement panel below. The page's only <h1>.
 */
export function PageHero({ title, actions, children, label }: { title: string; actions?: ReactNode; children?: ReactNode; label?: string }) {
  return (
    <>
      <div className="page-head">
        <h1>{title}</h1>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {children && <section className="statement" aria-label={label ?? `${title} summary`}>{children}</section>}
    </>
  );
}
