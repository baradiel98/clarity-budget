import { RefreshCw } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { tr } from '@clarity/shared';
import { isUpdateOffered, onUpdateChange, postponeUpdate, reloadIntoUpdate } from '../platform/update';

/** Shown once a newer version of Clarity has been downloaded. Reloading is the user's choice. */
export function UpdateBanner() {
  const offered = useSyncExternalStore(onUpdateChange, isUpdateOffered);
  if (!offered) return null;
  return (
    <div className="toast update-banner" role="status" data-testid="update-banner">
      <RefreshCw size={16} aria-hidden />
      <span>{tr('A new version of Clarity is ready.', 'Hay una nueva versión de Clarity lista.')}</span>
      <button className="btn btn-ghost btn-sm" onClick={postponeUpdate}>{tr('Later', 'Más tarde')}</button>
      <button className="btn btn-primary btn-sm" onClick={() => void reloadIntoUpdate()}>{tr('Reload', 'Recargar')}</button>
    </div>
  );
}
