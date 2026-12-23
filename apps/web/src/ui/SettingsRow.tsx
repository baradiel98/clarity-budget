import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Phase 37: one line of Settings: a bead, what it is, what it does, and its control (below the text where it's narrow). */
export function SettingsRow({ icon: I, title, hint, danger, children, note, testId }: { icon: LucideIcon; title: ReactNode; hint?: ReactNode; danger?: boolean; children?: ReactNode; note?: ReactNode; testId?: string }) {
  return (
    <div className={`kv set-row ${danger ? 'danger' : ''}`} data-testid={testId}>
      <span className="set-bead" aria-hidden><I size={18} strokeWidth={1.9} /></span>
      <div>
        <div className={`set-title ${danger ? 'neg' : ''}`}>{title}</div>
        {hint && <div className="hint">{hint}</div>}
        {note}
      </div>
      {children && <div className="set-act">{children}</div>}
    </div>
  );
}
