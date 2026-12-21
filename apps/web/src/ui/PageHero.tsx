import { tr } from '@clarity/shared';
import type { ReactNode } from 'react';

/**
 * A screen's head and its one headline figure (Phase 10D, direction B): the title and controls on the neutral page
 * head; the figure (children) on the single brand-blue statement panel below. The page's only <h1>.
 */
export function PageHero({ title, actions, children, label, controls, tone }: { title: string; actions?: ReactNode; children?: ReactNode; label?: string; /** Phase 19b: between the title and the panel (e.g. a filter the panel depends on). */ controls?: ReactNode; /** Phase 23: 'plain' = the figure on the page itself, no card (Budget). */ tone?: 'plain' }) {
  return (
    <>
      <div className="page-head">
        <h1>{title}</h1>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {controls}
      {children && <section className={tone ? `statement ${tone}` : 'statement'} aria-label={label ?? tr(`${title} summary`, `Resumen de ${title}`)}>{children}</section>}
    </>
  );
}
