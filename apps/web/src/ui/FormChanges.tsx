import { FORM_CHANGED, formFieldText, type FormKey } from '@clarity/data';
import { useEffect, useRef } from 'react';
import { useData } from '../state/session';

interface Sync { decide: (k: never, theirs: boolean) => void; updated: PropertyKey[]; conflicts: PropertyKey[]; base: object | null; mine: object }

/** Phase 13A: what another tab changed in the record this form is editing, and the choice where both changed one field (useFormSync). */
export function FormChanges({ sync }: { sync: Sync }) {
  const data = useData();
  // it may be below the visible part of a small screen's form
  const box = useRef<HTMLDivElement>(null);
  const shown = [...sync.updated, '|', ...sync.conflicts].join();
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, [shown]);
  if (!sync.updated.length && !sync.conflicts.length) return null;
  const text = (k: PropertyKey, from: object | null) => formFieldText(data, k as FormKey, (from as Record<PropertyKey, unknown> | null)?.[k]);
  return (
    <div ref={box} style={{ scrollMarginBlock: 16 }} className={`callout ${sync.conflicts.length ? 'warn' : ''}`} role="status" data-testid="form-changes">
      <strong>{FORM_CHANGED.title}</strong>
      {sync.updated.length > 0 && <p style={{ margin: '4px 0 0' }}>{FORM_CHANGED.updated(sync.updated.map((k) => text(k, sync.base).label))}</p>}
      {sync.conflicts.map((k) => {
        const theirs = text(k, sync.base);
        const mine = text(k, sync.mine);
        return (
          <div key={String(k)} style={{ marginTop: 8 }} data-testid={`form-conflict-${String(k)}`}>
            <p style={{ margin: '0 0 8px' }}>{FORM_CHANGED.both(theirs.label, theirs.text, mine.text)}</p>
            <div className="row wrap" style={{ gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => sync.decide(k as never, true)}>{FORM_CHANGED.use(theirs.text)}</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => sync.decide(k as never, false)}>{FORM_CHANGED.keep(mine.text)}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
