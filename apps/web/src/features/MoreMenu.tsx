import { type CSSProperties, useMemo } from 'react';
import { netWorthView } from '@clarity/data';
import { DESTINATIONS, formatCents, TERMS, tr } from '@clarity/shared';
import { Landmark, Lightbulb, Lock, MessageSquareText, Settings, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { Link } from '../lib/router';
import { useData, useSession } from '../state/session';
import { Dialog } from '../ui/Dialog';
import { Orb } from '../ui/Orb';
import { Sky } from '../ui/Sky';

/**
 * Phase 46: what ☰ opens on phones. The sky opens out of the button itself and closes back into it, with ✕ where ☰ was: Net
 * worth in the sun (the moon in dark), the other tools on the ground under it, then Settings, Privacy Center and Lock.
 */
export function MoreMenu({ from, onClose, onLock }: { from: HTMLElement; onClose: () => void; onLock?: (() => void) | undefined }) {
  const data = useData(), { today } = useSession();
  const nw = useMemo(() => netWorthView(data, today), [data, today]);
  const total = nw.groups.length > 0 ? formatCents(nw.netCents, nw.currency) : null;
  const icon = { size: 24, strokeWidth: 1.9, 'aria-hidden': true } as const;
  return (
    <Dialog variant="sky" from={from} title={TERMS.tabs.more} onClose={onClose}>
      <Sky />
      <div className="sm-scroll" onClick={(e) => { if ((e.target as Element).closest('a')) onClose(); }}>
        <div className="sm-sun">
          <Link to="/net-worth" className="sm-orb">
            <Orb>
              <Landmark {...icon} />
              <span className="orb-k">{DESTINATIONS.netWorth.title}</span>
              {total
                ? <span className="orb-v money" data-testid="more-net-worth" style={{ '--len': total.length } as CSSProperties}>{total}</span>
                : <span className="orb-s">{DESTINATIONS.netWorth.subtitle}</span>}
              {total && nw.otherCurrency.length > 0 && <span className="orb-s">{tr('Not every account is counted', 'No cuenta todas las cuentas')}</span>}
            </Orb>
          </Link>
        </div>
        <div className="sm-ground">
          <div className="sm-tools">
            <Link to="/insights"><Lightbulb {...icon} /><span>{DESTINATIONS.insights.title}</span></Link>
            <Link to="/ask"><MessageSquareText {...icon} /><span>{DESTINATIONS.ask.title}</span></Link>
            <Link to="/capture"><Sparkles {...icon} /><span>{DESTINATIONS.capture.title}</span></Link>
            <Link to="/import"><Upload {...icon} /><span>{TERMS.importStatement}</span></Link>
          </div>
          <div className="sm-foot">
            <Link to="/settings"><Settings {...icon} /><span>{TERMS.tabs.settings}</span></Link>
            <Link to="/privacy"><ShieldCheck {...icon} /><span>{TERMS.privacyCenter}</span></Link>
            {onLock && <button onClick={onLock}><Lock {...icon} /><span>{tr('Lock', 'Bloquear')}</span></button>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
