import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildBalanceDay } from '@clarity/data';
import { addDays, formatShortDate, formatWeekdayDate, type Account } from '@clarity/shared';
import { useData, useSession } from '../state/session';
import { Money } from '../ui/Money';
import { BalanceDialog } from './Settings';

const BASIS: Record<string, string> = { estimated: 'estimated', overdue: 'overdue', planned: 'planned', hypothetical: 'what-if', overdrawn: 'overdrawn' };

/**
 * Phase 10M: "Your bank should show" (Balance by day). Every figure is the shared `buildBalanceDay`: recorded balances
 * for today and past days (posted and pending apart), Planning's projection for future days, never a guess before an
 * account's opening date or past the Planning window.
 */
export function BalanceDay() {
  const data = useData();
  const { today } = useSession();
  const [date, setDate] = useState(today);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [check, setCheck] = useState<Account | null>(null);
  const v = useMemo(() => buildBalanceDay(data, today, date, focusId), [data, today, date, focusId]);
  const cur = v.baseCurrency;
  const focus = data.accounts.find((a) => a.id === v.focusId);
  const recorded = v.kind === 'past' || v.kind === 'today';
  const when = v.kind === 'today' ? 'today' : formatShortDate(date);

  return (
    <div className="balance-day">
      <div className="page-head">
        <div><h1>Balance by day</h1><div className="sub muted t-callout">Your bank should show</div></div>
      </div>

      <div className="bd-nav" role="group" aria-label="Day">
        <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></button>
        <label className="bd-date">
          <span className="bd-date-text" aria-hidden><b>{formatWeekdayDate(date)}</b><CalendarDays size={16} /></span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" data-testid="bd-date" />
        </label>
        <button className="icon-btn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={18} /></button>
        {date !== today && <button className="btn btn-secondary btn-sm" onClick={() => setDate(today)}>Today</button>}
      </div>
      <p className="bd-kind" data-testid="bd-kind" aria-live="polite">
        {v.kind === 'future' ? <><span className="pill proj">Projected</span> not recorded yet: what’s scheduled, estimates included</>
          : v.kind === 'beyond' ? <>Projections run through {formatWeekdayDate(v.windowEnd)}.</>
          : <><span className="pill">Recorded</span> from the transactions you’ve recorded{v.kind === 'today' ? ' · today' : ''}</>}
      </p>

      <section className="card statement bd-hero" aria-labelledby="h-bd-cash">
        <h2 className="overline" id="h-bd-cash">Spendable cash, end of {when}</h2>
        {v.cashCents === null ? (
          <p className="t-callout muted" data-testid="bd-cash-none">{v.kind === 'beyond' ? 'Not projected this far ahead.' : 'Not known for this day: it is before your accounts’ balances were entered.'}</p>
        ) : (
          <div className="v money t-hero" data-testid="bd-cash"><Money cents={v.cashCents} currency={cur} splitCents /></div>
        )}
        <p className="hero-sub">{recorded ? 'Only as accurate as what’s been recorded: a fee you never entered won’t be here.' : 'If income arrives and bills are paid as scheduled; estimated amounts can differ.'}</p>
        {v.kind === 'today' && focus && <div className="sts-actions"><button className="btn btn-primary" onClick={() => setCheck(focus)} data-testid="bd-check">Matches my bank?</button></div>}
      </section>

      <section className="card tcard" aria-labelledby="h-bd-accts" data-testid="bd-accounts">
        <div className="thead"><h2 className="t" id="h-bd-accts">Should be in your bank</h2>{recorded ? <><span className="c">Posted</span><span className="c">Pending</span></> : <span className="c">{v.kind === 'beyond' ? '' : 'Projected'}</span>}</div>
        {v.accounts.map((a) => (
          <div className="tr" key={a.accountId} data-testid={`bd-acct-${a.accountId}`}>
            <span className="n">{a.name}<small>{!a.known ? (v.kind === 'beyond' ? 'not projected' : `not known before ${formatShortDate(a.knownFrom)}`) : a.isCard ? ((a.cents ?? 0) <= 0 ? 'owed' : 'in credit') : a.spendable ? 'spendable' : 'not spendable cash'}</small></span>
            {recorded ? (
              <>
                <span className="c num">{a.postedCents === null ? '—' : <Money cents={a.isCard ? Math.abs(a.postedCents) : a.postedCents} currency={a.currency} />}</span>
                <span className="c num q">{a.pendingCents === null ? '—' : a.pendingCents === 0 ? 'None' : <Money cents={a.pendingCents} currency={a.currency} sign="always" />}</span>
              </>
            ) : (
              <span className="c num">{a.cents === null ? '—' : <Money cents={a.isCard ? Math.abs(a.cents) : a.cents} currency={a.currency} />}</span>
            )}
          </div>
        ))}
      </section>

      {focus && v.kind !== 'beyond' && (
        <section className="card tcard" aria-labelledby="h-bd-days" data-testid="bd-days">
          <div className="thead">
            <h2 className="t" id="h-bd-days">{recorded ? 'The days before' : 'What happens until then'}</h2>
            <label className="bd-acct"><span className="sr-only">Account</span>
              <select className="select" value={focus.id} onChange={(e) => setFocusId(e.target.value)}>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
          </div>
          <div className="tr th"><span className="n">Day</span><span className="c">Change</span><span className="c">Balance</span></div>
          {v.startCents !== null && v.startDate && (
            <div className="tr"><span className="n">{v.startDate === today ? 'Today' : formatShortDate(v.startDate)}<small>{v.startDate === today ? 'recorded' : 'end of the day'}</small></span><span className="c q">—</span><span className="c num"><Money cents={v.startCents} currency={focus.currency} /></span></div>
          )}
          {v.rows.length === 0 && <p className="t-callout muted" style={{ padding: '10px 0' }}>{date < focus.openingDate ? `Not known before ${formatShortDate(focus.openingDate)}.` : 'Nothing changes this account in these days.'}</p>}
          {v.rows.map((r) => (
            <div className="tr" key={r.date} data-testid="bd-row">
              <span className="n">{formatShortDate(r.date)}<small>{r.labels.length ? r.labels.map((l, i) => `${l}${r.bases[i] && BASIS[r.bases[i]!] ? ` (${BASIS[r.bases[i]!]})` : ''}`).join(' · ') : 'no change'}</small></span>
              <span className={`c num ${r.changeCents > 0 ? 'pos' : 'q'}`}>{r.changeCents === 0 ? '—' : <Money cents={r.changeCents} currency={focus.currency} sign="always" />}</span>
              <span className="c num"><Money cents={r.endCents} currency={focus.currency} /></span>
            </div>
          ))}
        </section>
      )}
      {check && <BalanceDialog account={check} onClose={() => setCheck(null)} />}
    </div>
  );
}
