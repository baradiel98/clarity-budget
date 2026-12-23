import { RefreshCw } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { tr } from '@clarity/shared';
import { useSession } from '../state/session';
import { allowReload } from '../lib/unsaved';
import { isUpdateOffered, onUpdateChange, postponeUpdate, reloadIntoUpdate } from '../platform/update';
import { GlassFace } from './Glass';

/** Phase 11D: an open form, a statement being reviewed or drafts: a reload would throw them away (the same marks as in state/session). */
const unsavedWork = () => !!document.querySelector('[role="dialog"], [data-draft], [data-unsaved]');

/** Shown once a newer version of Clarity has been downloaded. Reloading is the user's choice; with unsaved work, it asks first. */
export function UpdateBanner() {
  const offered = useSyncExternalStore(onUpdateChange, isUpdateOffered);
  const { behind, phase } = useSession();
  const [warned, setWarned] = useState(false);
  // Phase 12B: a field saves when it is left, which pressing Reload does; let that finish before looking and reloading
  const reload = async () => {
    if (phase.kind === 'ready') await phase.store.whenSettled();
    await new Promise((r) => setTimeout(r));
    if (!warned && unsavedWork()) return setWarned(true);
    allowReload();
    await reloadIntoUpdate();
  };
  if (!offered || behind) return null; // Phase 11C: one message at a time; this one floats and can wait
  return (
    <div className="toast update-banner" role="status" data-testid="update-banner">
      <RefreshCw size={16} aria-hidden />
      <span>{warned ? tr('Reloading loses what you haven’t saved here.', 'Al recargar se pierde lo que no guardaste aquí.') : tr('A new version of Clarity is ready.', 'Hay una nueva versión de Clarity lista.')}</span>
      <button className="btn btn-ghost btn-sm" onClick={() => { setWarned(false); postponeUpdate(); }}>{tr('Later', 'Más tarde')}</button>
      <button className="btn btn-primary btn-sm" onClick={() => void reload()}><GlassFace />{warned ? tr('Reload anyway', 'Recargar igual') : tr('Reload', 'Recargar')}</button>
    </div>
  );
}
