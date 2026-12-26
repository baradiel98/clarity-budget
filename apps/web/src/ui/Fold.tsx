import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Unfold } from './Unfold';

/** Phase 64: a line that opens what is under it, by touch or keyboard: explanations and technical details that would otherwise sit in the way (or only in a hover title). */
export function Fold({ title, children, testId, className = '' }: { title: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`fold ${className}`}>
      <button type="button" className="fold-line" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid={testId}><span className="grow">{title}</span><ChevronDown size={18} className="chev" aria-hidden /></button>
      <Unfold open={open}>{() => <div className="fold-in" data-testid={testId ? `${testId}-in` : undefined}>{children}</div>}</Unfold>
    </div>
  );
}
