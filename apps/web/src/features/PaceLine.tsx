import * as Collapsible from '@animate-ui/react/primitives/radix-ui/collapsible';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { budgetPace, PACE_UI, paceHeadline, safeToSpendPerDay, weeklySpending, weeklyWords } from '@clarity/data';
import type { Dashboard } from '@clarity/engine';
import { useData, useSession } from '../state/session';
import { WeekCard } from './WeekCard';
import { WeeklyBars } from '../ui/WeeklyBars';

/** Phase 30 (owner-approved): this month's pace in one sentence; it opens into spending by week. Nothing without a budget. */
export function PaceLine({ sts }: { sts: Dashboard['safeToSpend'] }) {
  const data = useData();
  const { today } = useSession();
  const cur = data.settings.baseCurrency;
  const [open, setOpen] = useState(false);
  const pace = useMemo(() => budgetPace(data, today), [data, today]);
  const weeks = useMemo(() => weeklySpending(data, today), [data, today]);
  if (!pace || pace.budgetedCents <= 0) return null;
  const h = paceHeadline(pace, cur);
  const used = Math.min(1, Math.max(0, pace.spentCents / pace.budgetedCents));
  const cash = safeToSpendPerDay(sts, today)?.cents ?? 0;
  const against = weeklyWords(weeks, cur);
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className={`g11 pl ${h.tone}`} data-testid="pace-line">
      <Collapsible.Trigger asChild>
        <button type="button" className="pl-head">
          <span className="pl-text"><b>{h.title}</b> <span className="num">{h.rest}</span></span>
          <ChevronDown size={18} aria-hidden className="pl-chev" />
          <span className="pl-track" aria-hidden><i style={{ width: `${used * 100}%` }} /><em style={{ left: `${(pace.day / pace.daysInMonth) * 100}%` }} /></span>
        </button>
      </Collapsible.Trigger>
      <Collapsible.Content>
        <div className="pl-body">
          {against && <p className="pl-against">{against}</p>}
          <WeeklyBars w={weeks} currency={cur} today={today} detail={(week) => <WeekCard week={week} />} />
          {h.perDayCents !== null && cash < h.perDayCents && <p className="pl-cash">{PACE_UI.cashLess(cash, cur)}</p>}
          <p className="hint" style={{ margin: 0 }}>{PACE_UI.counts}</p>
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
