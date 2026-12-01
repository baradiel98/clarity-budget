import { useMemo, useState } from 'react';
import { merchantHistory } from '@clarity/data';
import { formatMonthYear, formatWeekdayDate, type WorkspaceData } from '@clarity/shared';
import { Money } from './Money';

const SHOWN = 3;

/**
 * Phase 12D (owner-approved combined design): in Edit transaction, this merchant's recorded history by month (same
 * currency only), newest first: the first three months, then the rest on request. Amounts as recorded (signed).
 */
export function MerchantHistory({ data, txId, today }: { data: WorkspaceData; txId: string; today: string }) {
  const h = useMemo(() => merchantHistory(data, txId, today), [data, txId, today]);
  const [all, setAll] = useState(false);
  if (!h || h.months.length === 0) return null;
  const months = all ? h.months : h.months.slice(0, SHOWN);
  const accountName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '';
  return (
    <section className="mh12" aria-labelledby="mh12-h" data-testid="merchant-history">
      <h3 id="mh12-h">{h.merchant}, recorded <span className="faint">· by month</span></h3>
      {months.map((m) => (
        <div key={m.month} className="mh12-month" data-testid="merchant-month">
          <div className="mh12-head"><span>{formatMonthYear(`${m.month}-01`)}{m.month === today.slice(0, 7) ? ' so far' : ''}</span><b className="num"><Money cents={m.totalCents} currency={h.currency} /></b></div>
          {m.rows.map((t) => (
            <div key={t.id} className="mh12-row"><span>{formatWeekdayDate(t.date)} · {accountName(t.accountId)}</span><span className="num"><Money cents={t.amountCents} currency={h.currency} /></span></div>
          ))}
        </div>
      ))}
      {h.months.length > SHOWN && (
        <button type="button" className="btn-link" data-testid="merchant-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show ${h.months.length - SHOWN} earlier month${h.months.length - SHOWN === 1 ? '' : 's'}`}
        </button>
      )}
      {h.otherCurrencyCount > 0 && <p className="hint">{h.otherCurrencyCount} more in accounts of another currency, not added in.</p>}
    </section>
  );
}
