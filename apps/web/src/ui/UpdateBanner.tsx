import { RefreshCw } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { tr } from '@clarity/shared';
import { isUpdateReady, onUpdateReady } from '../platform/update';

/** Shown once a newer version of Clarity has been downloaded. Reloading is the user's choice. */
export function UpdateBanner() {
  const ready = useSyncExternalStore(onUpdateReady, isUpdateReady);
  if (!ready) return null;
  return (
    <div className="toast update-banner" role="status" data-testid="update-banner">
      <RefreshCw size={16} aria-hidden />
      <span>{tr('A new version of Clarity is ready.', 'Hay una nueva versión de Clarity lista.')}</span>
      <button className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>{tr('Reload', 'Recargar')}</button>
    </div>
  );
}
