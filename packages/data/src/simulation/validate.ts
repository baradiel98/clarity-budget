import { expandOccurrences, OVERDUE_LOOKBACK_DAYS, planningWindowEnd } from '@clarity/engine';
import { addDays, formatShortDate, type ISODate, type WorkspaceData } from '@clarity/shared';
import { engineInput } from '../selectors';
import type { ScenarioEdit, ScenarioIssue } from './types';

const isISODate = (d: unknown): d is ISODate => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  try { return addDays(d, 0) === d; } catch { return false; } // e.g. 2026-11-31 isn't a date
};
const isAmount = (c: unknown): c is number => typeof c === 'number' && Number.isSafeInteger(c) && c > 0;
export const occurrenceKeyOf = (recurringId: string, originalDate: ISODate) => `${recurringId}|${originalDate}`;

/**
 * Phase 5B.1: rules a scenario must meet before it is applied (all-or-nothing: any issue rejects the whole scenario).
 * The commands then apply every rule they already apply to real changes (transfer pairs, currencies, …); a command
 * error is reported the same way by applyScenario. This function reads only; it never changes `data`.
 * - edits have unique, non-empty ids;
 * - amounts are whole cents above zero; dates are real dates from today through the forecast window end;
 * - accounts exist and are active; a transfer's two accounts differ;
 * - an occurrence edit names an occurrence that exists in the window (from the overdue look-back to the window end),
 *   isn't already recorded as paid (`confirmed`) and is edited at most once; a move needs a different date.
 */
export function validateScenario(data: WorkspaceData, today: ISODate, edits: readonly ScenarioEdit[]): ScenarioIssue[] {
  const issues: ScenarioIssue[] = [];
  const add = (editId: string, field: string, message: string) => issues.push({ editId, field, message });
  if (!Array.isArray(edits) || edits.length === 0) return [{ editId: '', field: 'edits', message: 'Add at least one change to the scenario.' }];
  const windowEnd = planningWindowEnd(engineInput(data, today));
  const inWindow = (d: ISODate) => d >= today && d <= windowEnd;
  const occurrences = expandOccurrences(data.recurring, data.exceptions, data.transactions, { from: addDays(today, -OVERDUE_LOOKBACK_DAYS), to: windowEnd, today });
  const ids = new Set<string>();
  const editedOcc = new Set<string>();
  const account = (id: string) => data.accounts.find((a) => a.id === id);
  const checkAccount = (e: ScenarioEdit, field: string, id: string) => {
    const a = account(id);
    if (!a) add(e.id, field, 'That account no longer exists.');
    else if (a.archived) add(e.id, field, `${a.name} is archived.`);
  };
  const checkDate = (e: ScenarioEdit, field: string, d: unknown) => {
    if (!isISODate(d)) add(e.id, field, 'Enter a valid date.');
    else if (!inWindow(d)) add(e.id, field, d < today ? 'Choose today or a later date.' : `Choose a date on or before ${formatShortDate(windowEnd)}, the end of the forecast.`);
  };
  for (const e of edits) {
    if (!e || typeof e.id !== 'string' || !e.id) { add('', 'id', 'Every change needs an id.'); continue; }
    if (ids.has(e.id)) add(e.id, 'id', 'Two changes have the same id.');
    ids.add(e.id);
    switch (e.kind) {
      case 'purchase':
      case 'income':
        checkAccount(e, 'accountId', e.accountId);
        checkDate(e, 'date', e.date);
        if (!isAmount(e.amountCents)) add(e.id, 'amount', 'Enter an amount greater than zero.');
        if (e.status !== undefined && e.status !== 'confirmed' && e.status !== 'pending') add(e.id, 'status', 'Choose posted or pending.');
        break;
      case 'transfer':
        checkAccount(e, 'fromAccountId', e.fromAccountId);
        checkAccount(e, 'toAccountId', e.toAccountId);
        if (e.fromAccountId === e.toAccountId) add(e.id, 'toAccountId', 'Choose two different accounts.');
        checkDate(e, 'date', e.date);
        if (!isAmount(e.amountCents)) add(e.id, 'amount', 'Enter an amount greater than zero.');
        for (const [f, s] of [['status', e.status], ['toStatus', e.toStatus]] as const) if (s !== undefined && s !== 'confirmed' && s !== 'pending') add(e.id, f, 'Choose posted or pending.');
        break;
      case 'skip':
      case 'move':
      case 'setAmount': {
        const key = occurrenceKeyOf(e.recurringId, e.originalDate);
        const o = occurrences.find((x) => x.recurringId === e.recurringId && x.originalDate === e.originalDate);
        if (!o) { add(e.id, 'occurrence', 'That scheduled item isn\'t in the forecast.'); break; }
        if (o.status === 'confirmed') add(e.id, 'occurrence', `${o.name} on ${formatShortDate(o.date)} is already recorded as paid.`);
        if (editedOcc.has(key)) add(e.id, 'occurrence', `${o.name} on ${formatShortDate(o.date)} is changed more than once.`);
        editedOcc.add(key);
        if (e.kind === 'move') {
          checkDate(e, 'newDate', e.newDate);
          if (e.newDate === o.date) add(e.id, 'newDate', 'Choose a different date.');
        }
        if (e.kind === 'setAmount' && !isAmount(e.amountCents)) add(e.id, 'amount', 'Enter an amount greater than zero.');
        break;
      }
      default:
        add((e as { id: string }).id, 'kind', 'Unknown kind of change.');
    }
  }
  return issues;
}
