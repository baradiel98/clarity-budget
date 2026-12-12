import { ArrowDownLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildForecast, cashHistory, type Dashboard } from '@clarity/engine';
import { addDays, formatWeekdayDate, type WorkspaceData, tr } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { ForecastChart } from '../ui/ForecastChart';
import { Money } from '../ui/Money';
import { Runway } from '../ui/Runway';
import { Segmented } from '../ui/Segmented';

type Range = 'month' | '30' | '90';

/**
 * Phase 11B (owner-approved spec): the runway, the next income and the cash chart moved here from Home, unchanged:
 * Safe to Spend's period from today (paydays above, bills and transfers below, the low point), then cash over time
 * (the recorded last 14 days and the forecast to month-end, 30 or 90 days).
 */
export function CashOutlook({ data, today, d }: { data: WorkspaceData; today: string; d: Dashboard }) {
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency;
  const sts = d.safeToSpend;
  const [range, setRange] = useState<Range>('month');
  const forecast = useMemo(
    () => (range === 'month' ? d.forecast : buildForecast({ today, horizonEnd: addDays(today, Number(range)), accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, baseCurrency: cur, includeEstimatedIncome: true })),
    [range, d.forecast, data, today, cur],
  );
  const history = useMemo(() => cashHistory(data.accounts, data.transactions, addDays(today, -14), addDays(today, -1), cur), [data.accounts, data.transactions, today, cur]);
  return (
    <section className="group outlook cash-outlook" aria-labelledby="h-cash" data-testid="cash-outlook">
      <div className="group-head"><h2 className="group-title" id="h-cash">{tr('Cash over time', 'Efectivo en el tiempo')}</h2></div>
      <div className="tile">
        <Runway today={today} end={sts.horizonEnd} items={[...d.upcoming, ...d.upcomingLater]} low={sts.lowPoint} currency={cur} />
      </div>
      <div className="tile outlook-chart">
        <div className="next-income" role="group" aria-label={tr('Next income', 'Próximo ingreso')} data-testid="next-income">
          <div className={`cat-icon ${d.nextIncome ? 'inflow' : ''}`}><ArrowDownLeft size={17} /></div>
          {d.nextIncome ? (
            <>
              <div style={{ minWidth: 0 }}>
                <div className="overline">{tr('Next income', 'Próximo ingreso')}</div>
                <div className="t-callout">{d.nextIncome.name} · {formatWeekdayDate(d.nextIncome.date)}</div>
              </div>
              <div className="num pos" style={{ fontWeight: 600 }}><Money cents={d.nextIncome.amountCents} currency={cur} sign="always" /></div>
            </>
          ) : (
            <div style={{ minWidth: 0 }}>
              <div className="overline">{tr('Next income', 'Próximo ingreso')}</div>
              <div className="t-callout muted">{tr('None with a known amount is scheduled.', 'No hay ninguno programado con monto conocido.')} <button className="btn-link" onClick={() => navigate('/planning')}>{tr('Add income', 'Agregar ingreso')}</button></div>
            </div>
          )}
        </div>
        <div className="row between wrap chart-head">
          <span className="overline">{tr('Cash over time', 'Efectivo en el tiempo')}</span>
          <Segmented label={tr('Chart range', 'Rango de la gráfica')} value={range} onChange={setRange} options={[{ value: 'month', label: tr('Month-end', 'Fin de mes') }, { value: '30', label: tr('30 days', '30 días') }, { value: '90', label: tr('90 days', '90 días') }]} />
        </div>
        <ForecastChart history={history} forecast={forecast} currency={cur} reserve={data.settings.minReserveCents} monthEnd={d.monthEnd.date} />
      </div>
    </section>
  );
}
