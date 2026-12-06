import { householdPeople, HOUSEHOLD_UI } from '@clarity/data';
import { useData } from '../state/session';
import { Field } from './Field';

/** Phase 19b: who an account or asset belongs to. '' = Shared. Shown only once someone is in the household. */
export function OwnerSelect({ value, onChange, error, hint }: { value: string; onChange: (v: string) => void; error?: string; hint?: string }) {
  const data = useData();
  return (
    <Field label={HOUSEHOLD_UI.owner} error={error} hint={hint}>
      {(id) => (
        <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)} data-testid="owner-select">
          {householdPeople(data).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="">{HOUSEHOLD_UI.shared}</option>
        </select>
      )}
    </Field>
  );
}
