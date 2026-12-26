import { tr } from '@clarity/shared';
import { ChevronLeft } from 'lucide-react';
import { useRouter } from '../lib/router';

/** Phase 64 (review L15): the way back from a page opened from Settings; the address it names, also when the page was opened by its link. */
export function PageBack({ to, label }: { to: string; label: string }) {
  const { navigate } = useRouter();
  return <button type="button" className="btn btn-secondary btn-sm page-back" aria-label={tr(`Back to ${label}`, `Volver a ${label}`)} onClick={() => navigate(to)} data-testid="page-back"><ChevronLeft size={16} aria-hidden /> {label}</button>;
}
