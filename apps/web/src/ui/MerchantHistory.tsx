import { useMemo, useState } from 'react';
import { merchantHistory } from '@clarity/data';
import { formatMonthYear, formatWeekdayDate, type WorkspaceData, tr } from '@clarity/shared';
import { Money } from './Money';
import { Unfold } from './Unfold';

const SHOWN = 3;

/**
 * Phase 12D (owner-approved combined design): in Edit transaction, this merchant's recorded history by month (same
 * currency only), newest first: the first three months, then the rest on request. Amounts as recorded (signed).
 */
export function MerchantHistory({ data, txId, today }: { data: WorkspaceData; txId: string; today: string }) {
  const h = useMemo(() => merchantHistory(data, txId, today), [data, txId, today]);
  const [all, setAll] = useState(false);
  if (!h || h.months.length === 0) return null;
  const accountName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const month = (m: (typeof h.months)[number]) => (
    <div key={m.month} className="mh12-month" data-testid="merchant-month">
      <div className="mh12-head"><span>{formatMonthYear(`${m.month}-01`)}{m.month === today.slice(0, 7) ? tr(' so far', ' hasta ahora') : ''}</span><b className="num"><Money cents={m.totalCents} currency={h.currency} /></b></div>
      {m.rows.map((t) => (
        <div key={t.id} className="mh12-row"><span>{formatWeekdayDate(t.date)} · {accountName(t.accountId)}</span><span className="num"><Money cents={t.amountCents} currency={h.currency} /></span></div>
      ))}
    </div>
  );
  return (
    <section className="mh12" aria-labelledby="mh12-h" data-testid="merchant-history">
      <h3 id="mh12-h">{h.merchant}{tr(', recorded', ', registrado')} <span className="faint">{tr('· by month', '· por mes')}</span></h3>
      {h.months.slice(0, SHOWN).map(month)}
      <Unfold open={all}>{() => h.months.slice(SHOWN).map(month)}</Unfold>
      {h.months.length > SHOWN && (
        <button type="button" className="btn-link" data-testid="merchant-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? tr('Show fewer', 'Mostrar menos') : tr(`Show ${h.months.length - SHOWN} earlier month${h.months.length - SHOWN === 1 ? '' : 's'}`, `Mostrar ${h.months.length - SHOWN === 1 ? `1 mes anterior` : `${h.months.length - SHOWN} meses anteriores`}`)}
        </button>
      )}
      {h.otherCurrencyCount > 0 && <p className="hint">{tr(`${h.otherCurrencyCount} more in accounts of another currency, not added in.`, `${h.otherCurrencyCount} más en cuentas de otra moneda, no se suman.`)}</p>}
    </section>
  );
}
