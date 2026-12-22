import { LOOK_UI, type lookOf } from '@clarity/data';

type LookId = ReturnType<typeof lookOf>;
/** Phase 27: the six colours, each shown as its own sky. A press applies it at once, like the other look settings. */
export function LookPicker({ value, onChange }: { value: LookId; onChange: (v: LookId) => void }) {
  return (
    <div className="looks" role="group" aria-label={LOOK_UI.label}>
      {LOOK_UI.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} data-testid={`look-${o.value}`}>
          <i data-look-swatch={o.value} aria-hidden /><span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
