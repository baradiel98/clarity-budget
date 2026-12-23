import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildBalanceDay } from '@clarity/data';
import { addDays, formatShortDate, formatWeekdayDate, type Account, tr } from '@clarity/shared';
import { useData, useSession } from '../state/session';
import { Money } from '../ui/Money';
import { BalanceDialog } from './Settings';
import { GlassFace } from '../ui/Glass';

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
        <div><h1>{tr('Balance by day', 'Saldo por día')}</h1><div className="sub muted t-callout">{tr('Your bank should show', 'Tu banco debería mostrar')}</div></div>
      </div>

      <div className="bd-nav" role="group" aria-label={tr('Day', 'Día')}>
        <button className="icon-btn" aria-label={tr('Previous day', 'Día anterior')} onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={18} /></button>
        <label className="bd-date">
          <span className="bd-date-text" aria-hidden><b>{formatWeekdayDate(date)}</b><CalendarDays size={16} /></span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={tr('Date', 'Fecha')} data-testid="bd-date" />
        </label>
        <button className="icon-btn" aria-label={tr('Next day', 'Día siguiente')} onClick={() => setDate(addDays(date, 1))}><ChevronRight size={18} /></button>
        {date !== today && <button className="btn btn-secondary btn-sm" onClick={() => setDate(today)}>{tr('Today', 'Hoy')}</button>}
      </div>
      <p className="bd-kind" data-testid="bd-kind" aria-live="polite">
        {v.kind === 'future' ? <><span className="pill proj">{tr('Projected', 'Proyectado')}</span> {tr('not recorded yet: what’s scheduled, estimates included', 'aún no registrado: lo programado, con estimados incluidos')}</>
          : v.kind === 'beyond' ? <>{tr('Projections run through', 'Las proyecciones llegan hasta el')} {formatWeekdayDate(v.windowEnd)}.</>
          : <><span className="pill">{tr('Recorded', 'Registrado')}</span> {tr('from the transactions you’ve recorded', 'según los movimientos que registraste')}{v.kind === 'today' ? tr(' · today', ' · hoy') : ''}</>}
      </p>

      <section className="card statement bd-hero" aria-labelledby="h-bd-cash">
        <h2 className="overline" id="h-bd-cash">{tr(`Spendable cash, end of ${when}`, v.kind === 'today' ? 'Efectivo disponible al final de hoy' : `Efectivo disponible al final del ${when}`)}</h2>
        {v.cashCents === null ? (
          <p className="t-callout muted" data-testid="bd-cash-none">{v.kind === 'beyond' ? tr('Not projected this far ahead.', 'No se proyecta tan adelante.') : tr('Not known for this day: it is before your accounts’ balances were entered.', 'No se sabe para este día: es anterior a cuando se ingresaron los saldos de tus cuentas.')}</p>
        ) : (
          <div className="v money t-hero" data-testid="bd-cash"><Money cents={v.cashCents} currency={cur} splitCents /></div>
        )}
        <p className="hero-sub">{recorded ? tr('Only as accurate as what’s been recorded: a fee you never entered won’t be here.', 'Solo es tan preciso como lo registrado: una comisión que nunca anotaste no aparecerá aquí.') : tr('If income arrives and bills are paid as scheduled; estimated amounts can differ.', 'Si los ingresos llegan y las facturas se pagan según lo programado; los montos estimados pueden variar.')}</p>
        {v.kind === 'today' && focus && <div className="sts-actions"><button className="btn btn-primary" onClick={() => setCheck(focus)} data-testid="bd-check"><GlassFace />{tr('Matches my bank?', '¿Coincide con mi banco?')}</button></div>}
      </section>

      <section className="card tcard" aria-labelledby="h-bd-accts" data-testid="bd-accounts">
        <div className="thead"><h2 className="t" id="h-bd-accts">{tr('Should be in your bank', 'Debería estar en tu banco')}</h2>{recorded ? <><span className="c">{tr('Posted', 'Procesado')}</span><span className="c">{tr('Pending', 'Pendiente')}</span></> : <span className="c">{v.kind === 'beyond' ? '' : tr('Projected', 'Proyectado')}</span>}</div>
        {v.accounts.map((a) => (
          <div className="tr" key={a.accountId} data-testid={`bd-acct-${a.accountId}`}>
            <span className="n">{a.name}<small>{!a.known ? (v.kind === 'beyond' ? tr('not projected', 'no proyectado') : tr(`not known before ${formatShortDate(a.knownFrom)}`, `no se sabe antes del ${formatShortDate(a.knownFrom)}`)) : a.spendable ? 'spendable' : tr('not spendable cash', 'no es efectivo disponible')}</small></span>
            {recorded ? (
              <>
                <span className="c num">{a.postedCents === null ? '—' : <Money cents={a.postedCents} currency={a.currency} />}</span>
                <span className="c num q">{a.pendingCents === null ? '—' : a.pendingCents === 0 ? tr('None', 'Ninguno') : <Money cents={a.pendingCents} currency={a.currency} sign="always" />}</span>
              </>
            ) : (
              <span className="c num">{a.cents === null ? '—' : <Money cents={a.cents} currency={a.currency} />}</span>
            )}
          </div>
        ))}
      </section>

      {focus && v.kind !== 'beyond' && (
        <section className="card tcard" aria-labelledby="h-bd-days" data-testid="bd-days">
          <div className="thead">
            <h2 className="t" id="h-bd-days">{recorded ? tr('The days before', 'Los días anteriores') : tr('What happens until then', 'Lo que pasa hasta entonces')}</h2>
            <label className="bd-acct"><span className="sr-only">{tr('Account', 'Cuenta')}</span>
              <select className="select" value={focus.id} onChange={(e) => setFocusId(e.target.value)}>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
          </div>
          <div className="tr th"><span className="n">{tr('Day', 'Día')}</span><span className="c">{tr('Change', 'Cambio')}</span><span className="c">{tr('Balance', 'Saldo')}</span></div>
          {v.startCents !== null && v.startDate && (
            <div className="tr"><span className="n">{v.startDate === today ? tr('Today', 'Hoy') : formatShortDate(v.startDate)}<small>{v.startDate === today ? 'recorded' : tr('end of the day', 'fin del día')}</small></span><span className="c q">—</span><span className="c num"><Money cents={v.startCents} currency={focus.currency} /></span></div>
          )}
          {v.rows.length === 0 && <p className="t-callout muted" style={{ padding: '10px 0' }}>{date < focus.openingDate ? tr(`Not known before ${formatShortDate(focus.openingDate)}.`, `No se sabe antes del ${formatShortDate(focus.openingDate)}.`) : tr('Nothing changes this account in these days.', 'Nada cambia esta cuenta en estos días.')}</p>}
          {v.rows.map((r) => (
            <div className="tr" key={r.date} data-testid="bd-row">
              <span className="n">{formatShortDate(r.date)}<small>{r.labels.length ? r.labels.map((l, i) => `${l}${r.bases[i] && BASIS[r.bases[i]!] ? ` (${BASIS[r.bases[i]!]})` : ''}`).join(' · ') : tr('no change', 'sin cambio')}</small></span>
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
