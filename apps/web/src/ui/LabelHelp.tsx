import { INCOME_STATUS_LABEL, OCCURRENCE_STATUS_LABEL, STATUS_HELP, tr } from '@clarity/shared';
import { useState, type ReactNode } from 'react';
import { Fold } from './Fold';

type Status = { status: keyof typeof OCCURRENCE_STATUS_LABEL; isIncome: boolean };

/** Phase 64 (review L13): what the labels in the list above mean, by touch or keyboard, as the phone app has it (a hover title is never read on a phone). */
export function LabelHelp({ items, testId }: { items: { key: string; label: ReactNode; help: string }[]; testId: string }) {
  // once here it stays while the page is open: marking the only estimated bill paid took the line away and pulled up what is under it
  const [kept, setKept] = useState(items);
  const same = items.length === kept.length && items.every((x, i) => x.key === kept[i]!.key);
  if (items.length && !same) setKept(items);
  const shown = items.length ? items : kept;
  if (!shown.length) return null;
  return (
    <Fold className="label-help" title={tr('What do these labels mean?', '¿Qué significan estas etiquetas?')} testId={testId}>
      <dl>{shown.map((x) => <div key={x.key}><dt>{x.label}</dt><dd>{x.help}</dd></div>)}</dl>
    </Fold>
  );
}

/** One line for each different status in a list, in the order they appear. */
export function statusItems(list: Status[], label: (u: Status) => ReactNode): { key: string; label: ReactNode; help: string }[] {
  const seen = new Map<string, Status>();
  for (const u of list) seen.set(`${(u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status]}:${STATUS_HELP[u.status](u.isIncome)}`, u);
  return [...seen].map(([key, u]) => ({ key, label: label(u), help: STATUS_HELP[u.status](u.isIncome) }));
}
