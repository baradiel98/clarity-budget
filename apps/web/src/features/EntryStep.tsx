import { tr } from '@clarity/shared';
import { ChevronLeft } from 'lucide-react';
import { useEffect } from 'react';

/** Passphrase, recovery key, balance, paychecks, bill, first overview. */
const STEPS = 6;

/** Phase 44: the top of every setup page: back, how far along it is, and Skip where the page is optional. */
export function EntryTop({ step, onBack, onSkip, busy }: { step?: number; onBack?: () => void; onSkip?: () => void; busy?: boolean }) {
  // each page is seen from its top, also when the one before was scrolled or the browser scrolled to the focused control
  useEffect(() => { scrollTo(0, 0); }, [step]);
  return (
    <div className="en-top en-w">
      {onBack ? <button type="button" className="en-back" aria-label={tr('Back', 'Atrás')} onClick={onBack}><ChevronLeft size={22} aria-hidden /></button> : <span />}
      {step ? <div className="en-dots" role="img" aria-label={tr(`Step ${step} of ${STEPS}`, `Paso ${step} de ${STEPS}`)}>{Array.from({ length: STEPS }, (_, i) => <i key={i} className={i + 1 === step ? 'now' : i + 1 < step ? 'on' : ''} />)}</div> : <span />}
      {onSkip ? <button type="button" className="en-skip" disabled={busy} onClick={onSkip}>{tr('Skip', 'Omitir')}</button> : <span />}
    </div>
  );
}
