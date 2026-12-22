import { Layers } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { tr } from '@clarity/shared';
import { isUpdateOffered, onUpdateChange } from '../platform/update';
import { useSession } from '../state/session';

/** Phase 11B: another tab saved while a form is open here. The form stays; the numbers are marked as out of date. */
export function BehindBanner() {
  const { behind, showLatest } = useSession();
  const updateShown = useSyncExternalStore(onUpdateChange, isUpdateOffered);
  if (!behind) return null;
  return (
    <div className={`toast update-banner behind-banner ${updateShown ? 'below' : ''}`} role="status" data-testid="behind-banner">
      <Layers size={16} aria-hidden />
      <span>{tr('Clarity was changed in another tab, so these numbers are out of date. Show latest closes what you have open here.', 'Clarity se cambió en otra pestaña, así que estas cifras están desactualizadas. Ver lo más reciente cierra lo que tienes abierto aquí.')}</span>
      <button className="btn btn-primary btn-sm" onClick={() => void showLatest()}>{tr('Show latest', 'Ver lo más reciente')}</button>
    </div>
  );
}
