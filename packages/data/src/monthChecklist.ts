import { expandOccurrences, type Dashboard, type UpcomingItem } from '@clarity/engine';
import { endOfMonth, type Cents, type ISODate, type WorkspaceData } from '@clarity/shared';

/**
 * Phase 11B (Budget First Home): this month's bills and income as one checklist.
 *  - To come: the dashboard's own upcoming items dated through the end of the month (overdue, scheduled, estimated,
 *    amount unknown and planned), unchanged, so their actions (Mark paid / Record) and status words stay the engine's.
 *  - Done: this month's occurrences the engine marks confirmed (Paid / Received) or skipped, through month end (a bill
 *    paid early is done, not lost); the amount is the recorded transaction's when there is one.
 * Nothing new is calculated.
 */
export interface ChecklistDone {
  key: string;
  date: ISODate;
  label: string;
  /** Signed: money in positive, money out negative. */
  cents: Cents;
  isIncome: boolean;
  status: 'confirmed' | 'skipped';
}

export interface MonthChecklist {
  from: ISODate;
  to: ISODate;
  toCome: UpcomingItem[];
  done: ChecklistDone[];
  total: number;
}

export function buildMonthChecklist(data: WorkspaceData, today: ISODate, d: Dashboard): MonthChecklist {
  const from = `${today.slice(0, 8)}01`;
  const to = endOfMonth(today);
  const txById = new Map(data.transactions.map((t) => [t.id, t]));
  const done: ChecklistDone[] = expandOccurrences(data.recurring, data.exceptions, data.transactions, { from, to, today })
    .filter((o) => o.status === 'confirmed' || o.status === 'skipped')
    .map((o) => {
      const t = o.matchedTxId ? txById.get(o.matchedTxId) : undefined;
      const isIncome = o.kind === 'income';
      const size = t ? Math.abs(t.amountCents) : o.amountCents;
      return { key: o.key, date: t?.date ?? o.date, label: o.name, cents: isIncome ? size : -size, isIncome, status: o.status as 'confirmed' | 'skipped' };
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.label.localeCompare(b.label)));
  const toCome = d.upcoming.filter((u) => u.date <= to);
  return { from, to, toCome, done, total: done.length + toCome.length };
}
