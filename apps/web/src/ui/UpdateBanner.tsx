import { RefreshCw } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { tr } from '@clarity/shared';
import { useSession } from '../state/session';
import { isUpdateOffered, onUpdateChange, postponeUpdate, reloadIntoUpdate } from '../platform/update';

/** Shown once a newer version of Clarity has been downloaded. Reloading is the user's choice. */
export function UpdateBanner() {
  const offered = useSyncExternalStore(onUpdateChange, isUpdateOffered);
  const { behind } = useSession();
  if (!offered || behind) return null; // Phase 11C: one message at a time; this one floats and can wait
  return (
    <div className="toast update-banner" role="status" data-testid="update-banner">
      <RefreshCw size={16} aria-hidden />
      <span>{tr('A new version of Clarity is ready.', 'Hay una nueva versión de Clarity lista.')}</span>
      <button className="btn btn-ghost btn-sm" onClick={postponeUpdate}>{tr('Later', 'Más tarde')}</button>
      <button className="btn btn-primary btn-sm" onClick={() => void reloadIntoUpdate()}>{tr('Reload', 'Recargar')}</button>
    </div>
  );
}
