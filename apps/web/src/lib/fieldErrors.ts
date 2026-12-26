import { useState } from 'react';

type Errors = Record<string, string>;

/**
 * Phase 62 (review M8): a form's messages after a Save that was refused. A field's message goes as soon as it is no longer
 * true, and says the reason that is true now while the field is being corrected; it never comes back before the next Save.
 * `live`: what each field's own check says now (nothing when it is fine). `values`: what the fields hold, for messages
 * that came from saving instead: those go when their field changes. Messages about anything else stay until the next Save.
 */
export function useFieldErrors(live: Record<string, string | null | undefined>, values: Record<string, unknown> = {}): [Errors, (errors: Errors) => void] {
  const [held, setHeld] = useState<{ errors: Errors; own: string[]; values: Record<string, unknown> }>({ errors: {}, own: [], values: {} });
  const now: Errors = {};
  for (const [k, text] of Object.entries(held.errors)) {
    if (live[k]) now[k] = live[k];
    else if (!held.own.includes(k) && Object.is(values[k], held.values[k])) now[k] = text;
  }
  const same = Object.keys(held.errors).every((k) => now[k] === held.errors[k]);
  if (!same) setHeld({ ...held, errors: now });
  return [now, (errors) => setHeld({ errors, own: Object.keys(errors).filter((k) => live[k]), values })];
}
