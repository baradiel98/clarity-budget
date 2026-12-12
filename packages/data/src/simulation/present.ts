import { expandOccurrences, isCashAccount, ledgerAccounts, ledgerDayExplanation, OVERDUE_LOOKBACK_DAYS, planningWindowEnd, type DailyLedger, type Explanation, type LedgerEntry, type Occurrence, type Warning } from '@clarity/engine';
import {
  addDays, formatCents, formatShortDate, legsPendingOf, transferChoiceOf, WHATIF_BADGE, WHATIF_KIND_LABELS, WHATIF_RECORD_LABEL, WHATIF_STATUS_PENDING,
  WHATIF_STATUS_PLANNED, WHATIF_STATUS_POSTED, WHATIF_STATUS_SCHEDULED, type Account, type ID, type ISODate, type TransferSettlementChoice, type WorkspaceData, tr } from '@clarity/shared';
import { engineInput } from '../selectors';
import { occurrenceKeyOf } from './validate';
import type { DayChange, Outcome, ScenarioEdit, ScenarioIssue, ScenarioMarks, SimulationResult, WarningChange } from './types';

/**
 * Phase 5B.2: presentation helpers shared by the web and mobile What-if screens. Pure: they read a scenario, the real
 * workspace and the engine's results, and return text or a selection of the engine's own values. No financial figure
 * is calculated here (every amount shown comes from `simulate()` / the engine), and nothing is saved.
 */

export type WhatIfKind = ScenarioEdit['kind'];
export const WHATIF_KINDS: readonly WhatIfKind[] = ['purchase', 'income', 'transfer', 'skip', 'move', 'setAmount'];
export const whatIfKindLabel = (k: WhatIfKind) => WHATIF_KIND_LABELS[k];

/** Decision D3: posted or pending can be chosen only for a change dated today; a later change is planned. */
export const statusChoiceAllowed = (date: ISODate, today: ISODate) => date === today;

const PREFIX = WHATIF_RECORD_LABEL('');
/** The label the engine sees for a hypothetical record ("What-if: Shoes"), and the user's own label back from it. */
export const whatIfRecordLabel = (userLabel: string, kind: 'purchase' | 'income' | 'transfer') =>
  WHATIF_RECORD_LABEL(userLabel.trim() || WHATIF_KIND_LABELS[kind].split(' ')[0]!);
export const userLabelOf = (label: string) => (label.startsWith(PREFIX) ? label.slice(PREFIX.length) : label);

/** Drops a posted/pending choice the date doesn't allow (D3), so a change moved off today becomes planned. */
export function normalizeEdit(e: ScenarioEdit, today: ISODate): ScenarioEdit {
  if ((e.kind === 'purchase' || e.kind === 'income' || e.kind === 'transfer') && !statusChoiceAllowed(e.date, today)) {
    const { status: _s, ...rest } = e as ScenarioEdit & { status?: unknown; toStatus?: unknown };
    void _s;
    if (e.kind === 'transfer') { const { toStatus: _t, ...r2 } = rest as typeof rest & { toStatus?: unknown }; void _t; return r2 as ScenarioEdit; }
    return rest as ScenarioEdit;
  }
  return e;
}

/** The scenario with `draft` added (or replacing the edit with the same id, in place). */
export function proposeEdits(edits: readonly ScenarioEdit[], draft: ScenarioEdit, today: ISODate): ScenarioEdit[] {
  const d = normalizeEdit(draft, today);
  const i = edits.findIndex((e) => e.id === d.id);
  return i < 0 ? [...edits, d] : edits.map((e, j) => (j === i ? d : e));
}

export type WhatIfStatus = { kind: 'posted' | 'pending' | 'planned' | 'scheduled'; label: string };
/** How a change counts: posted today (default), pending today, planned for a later date, or a scheduled-item change. */
export function editStatus(e: ScenarioEdit, today: ISODate): WhatIfStatus {
  if (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount') return { kind: 'scheduled', label: WHATIF_STATUS_SCHEDULED };
  if (!statusChoiceAllowed(e.date, today)) return { kind: 'planned', label: WHATIF_STATUS_PLANNED(formatShortDate(e.date)) };
  const pending = e.kind === 'transfer' ? e.status === 'pending' || e.toStatus === 'pending' : e.status === 'pending';
  return pending ? { kind: 'pending', label: WHATIF_STATUS_PENDING } : { kind: 'posted', label: WHATIF_STATUS_POSTED };
}
/** The full badge text, always starting with "What-if" (never colour alone). */
export const editBadge = (e: ScenarioEdit, today: ISODate) => `${WHATIF_BADGE} · ${editStatus(e, today).label}`;

/** Money coming in today that is still pending (income, or a transfer's receiving side): not spendable until it posts. */
export function pendingMoneyIn(e: ScenarioEdit, today: ISODate): boolean {
  if (!statusChoiceAllowed((e as { date?: ISODate }).date ?? '', today)) return false;
  if (e.kind === 'income') return e.status === 'pending';
  if (e.kind === 'transfer') return e.toStatus === 'pending';
  return false;
}

/** The transfer status choice (the same four as the Add form) for a transfer edit, and back. */
export const transferChoiceOfEdit = (e: Extract<ScenarioEdit, { kind: 'transfer' }>): TransferSettlementChoice => transferChoiceOf(e.status === 'pending', e.toStatus === 'pending');
export function transferStatusOf(c: TransferSettlementChoice): { status: 'confirmed' | 'pending'; toStatus: 'confirmed' | 'pending' } {
  const p = legsPendingOf(c);
  return { status: p.fromPending ? 'pending' : 'confirmed', toStatus: p.toPending ? 'pending' : 'confirmed' };
}

/** Scheduled occurrences a what-if can change: in the forecast window, not recorded as paid, not already changed here. */
export function occurrenceChoices(data: WorkspaceData, today: ISODate, edits: readonly ScenarioEdit[], editingId?: string): Occurrence[] {
  const windowEnd = planningWindowEnd(engineInput(data, today));
  const taken = new Set(edits.filter((e) => e.id !== editingId && (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount')).map((e) => occurrenceKeyOf((e as { recurringId: ID }).recurringId, (e as { originalDate: ISODate }).originalDate)));
  return expandOccurrences(data.recurring, data.exceptions, data.transactions, { from: addDays(today, -OVERDUE_LOOKBACK_DAYS), to: windowEnd, today })
    .filter((o) => o.status !== 'confirmed' && o.date >= today && !taken.has(occurrenceKeyOf(o.recurringId, o.originalDate)))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));
}
/** The real exception already on an occurrence (moved, skipped or amount changed in the real plan), for the picker. */
export function realExceptionOf(data: WorkspaceData, o: Occurrence) {
  return data.exceptions.find((x) => x.recurringId === o.recurringId && x.originalDate === o.originalDate);
}

/** One-line title and detail for a change card. Amounts are the user's own inputs, formatted. */
export function describeEdit(e: ScenarioEdit, data: WorkspaceData): { title: string; detail: string } {
  const named = (kindLabel: string, label: string) => { const u = userLabelOf(label); return u === kindLabel ? kindLabel : `${kindLabel}: ${u}`; };
  const acct = (id: ID) => data.accounts.find((a) => a.id === id);
  const cur = (id: ID) => acct(id)?.currency ?? data.settings.baseCurrency;
  const occ = (rid: ID) => data.recurring.find((r) => r.id === rid);
  switch (e.kind) {
    case 'purchase':
    case 'income':
      return { title: named(WHATIF_KIND_LABELS[e.kind], e.label), detail: `${formatCents(e.amountCents, cur(e.accountId))} · ${acct(e.accountId)?.name ?? tr('Account', 'Cuenta')} · ${formatShortDate(e.date)}` };
    case 'transfer':
      return { title: named(tr('Transfer', 'Transferencia'), e.label), detail: `${formatCents(e.amountCents, cur(e.fromAccountId))} · ${acct(e.fromAccountId)?.name ?? tr('Account', 'Cuenta')} → ${acct(e.toAccountId)?.name ?? tr('Account', 'Cuenta')} · ${formatShortDate(e.date)}` };
    case 'skip':
      return { title: tr(`Skip ${occ(e.recurringId)?.name ?? 'scheduled item'}`, `Omitir ${occ(e.recurringId)?.name ?? 'elemento programado'}`), detail: tr(`Scheduled ${formatShortDate(e.originalDate)}`, `Programado el ${formatShortDate(e.originalDate)}`) };
    case 'move':
      return { title: tr(`Move ${occ(e.recurringId)?.name ?? 'scheduled item'}`, `Mover ${occ(e.recurringId)?.name ?? 'elemento programado'}`), detail: tr(`Scheduled ${formatShortDate(e.originalDate)} → ${formatShortDate(e.newDate)}`, `Programado el ${formatShortDate(e.originalDate)} → ${formatShortDate(e.newDate)}`) };
    case 'setAmount': {
      const r = occ(e.recurringId);
      return { title: tr(`Change ${r?.name ?? 'scheduled item'}`, `Cambiar ${r?.name ?? 'elemento programado'}`), detail: tr(`${formatCents(e.amountCents, r ? cur(r.accountId) : data.settings.baseCurrency)} on ${formatShortDate(e.originalDate)}`, `${formatCents(e.amountCents, r ? cur(r.accountId) : data.settings.baseCurrency)} el ${formatShortDate(e.originalDate)}`) };
    }
  }
}

/** Issues for one change, by field ('' editId = the scenario as a whole). */
export function issuesByField(issues: readonly ScenarioIssue[], editId: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) if (i.editId === editId) out[i.field] = out[i.field] ? `${out[i.field]} ${i.message}` : i.message;
  return out;
}
export const editsWithIssues = (issues: readonly ScenarioIssue[]) => [...new Set(issues.map((i) => i.editId))];

/** A figure shown as before → after. `deltaCents` is only ever the engine's own difference from the diff (never computed here). */
export interface SummaryRow {
  key: 'sts' | 'shortfall' | 'low' | 'monthEnd' | 'lowNext' | 'horizon' | 'window';
  label: string;
  before: { cents?: number; date?: ISODate; text?: string } | null;
  after: { cents?: number; date?: ISODate; text?: string } | null;
  deltaCents?: number;
  changed: boolean;
}
/** The low point is Safe to Spend's: through its horizon, which can end after month-end (review F1). */
export const lowPointLabel = (before: ISODate, after: ISODate) =>
  before === after ? tr(`Lowest point through ${formatShortDate(before)}`, `Punto más bajo hasta el ${formatShortDate(before)}`) : tr(`Lowest point through ${formatShortDate(before)} (now) / ${formatShortDate(after)} (with changes)`, `Punto más bajo hasta el ${formatShortDate(before)} (ahora) / ${formatShortDate(after)} (con cambios)`);
/**
 * The explanation behind a summary row, for the version shown: Safe to Spend's own explanation for Safe to Spend, its
 * shortfall and its low point (it lists "Lowest point: <date>" with that amount); the dashboard's for month-end.
 */
export function rowExplanation(key: SummaryRow['key'], o: Outcome): Explanation | null {
  if (key === 'sts' || key === 'low' || key === 'shortfall') return o.safeToSpend.explanation;
  if (key === 'monthEnd') return o.dashboard.monthEnd.explanation;
  if (key === 'lowNext') return o.dashboard.lowestBeforeNextIncome?.explanation ?? null;
  return null;
}
const HORIZON_REASON = {
  get next_month_end() { return tr('end of next month', 'fin del próximo mes'); },
  get next_income() { return tr('first dependable paycheck after this month', 'primer sueldo fiable después de este mes'); },
};
export function summaryRows(r: Extract<SimulationResult, { ok: true }>): SummaryRow[] {
  const d = r.diff;
  const s = d.safeToSpend;
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const rows: SummaryRow[] = [
    { key: 'sts', label: tr('Safe to Spend', 'Disponible para gastar'), before: { cents: s.cents.before }, after: { cents: s.cents.after }, deltaCents: s.deltaCents, changed: s.deltaCents !== 0 },
    { key: 'shortfall', label: tr('Shortfall', 'Faltante'), before: { cents: s.shortfallCents.before }, after: { cents: s.shortfallCents.after }, changed: s.shortfallCents.before !== s.shortfallCents.after },
    { key: 'low', label: lowPointLabel(s.horizonEnd.before, s.horizonEnd.after), before: { cents: s.lowPoint.before.cents, date: s.lowPoint.before.date }, after: { cents: s.lowPoint.after.cents, date: s.lowPoint.after.date }, changed: !eq(s.lowPoint.before, s.lowPoint.after) },
    { key: 'monthEnd', label: tr('Month-end', 'Fin de mes'), before: { cents: d.monthEnd.before }, after: { cents: d.monthEnd.after }, deltaCents: d.monthEnd.deltaCents, changed: d.monthEnd.deltaCents !== 0 },
    {
      key: 'lowNext', label: tr('Lowest before next income', 'Más bajo antes del próximo ingreso'),
      before: d.lowestBeforeNextIncome.before ? { cents: d.lowestBeforeNextIncome.before.cents, date: d.lowestBeforeNextIncome.before.date } : { text: tr('No dependable paycheck in the forecast', 'No hay un sueldo fiable en el pronóstico') },
      after: d.lowestBeforeNextIncome.after ? { cents: d.lowestBeforeNextIncome.after.cents, date: d.lowestBeforeNextIncome.after.date } : { text: tr('No dependable paycheck in the forecast', 'No hay un sueldo fiable en el pronóstico') },
      changed: !eq(d.lowestBeforeNextIncome.before, d.lowestBeforeNextIncome.after),
    },
  ];
  if (!eq(s.horizonEnd.before, s.horizonEnd.after) || s.horizonReason.before !== s.horizonReason.after) {
    rows.push({ key: 'horizon', label: tr('Safe to Spend counts through', 'Disponible para gastar cuenta hasta'), before: { date: s.horizonEnd.before, text: HORIZON_REASON[s.horizonReason.before] }, after: { date: s.horizonEnd.after, text: HORIZON_REASON[s.horizonReason.after] }, changed: true });
  }
  if (d.windowEnd.before !== d.windowEnd.after) rows.push({ key: 'window', label: tr('Forecast runs through', 'El pronóstico llega hasta'), before: { date: d.windowEnd.before }, after: { date: d.windowEnd.after }, changed: true });
  return rows;
}

/** Accounts offered in the Show chooser: those either version's ledger involves (the same rule as Planning's). */
export function whatIfLedgerChoices(r: Extract<SimulationResult, { ok: true }>): Account[] {
  const ids = new Set([...ledgerAccounts(r.baseline.input.accounts, r.baseline.forecast), ...ledgerAccounts(r.scenario.input.accounts, r.scenario.forecast)].map((a) => a.id));
  return r.baseline.input.accounts.filter((a) => ids.has(a.id));
}
/** Days whose closing balance differs, for all cash ('cash') or one account. A day outside one version's window is null. */
export const changedDays = (r: Extract<SimulationResult, { ok: true }>, scope: 'cash' | ID): DayChange[] => (scope === 'cash' ? r.diff.cashDays : r.diff.accountDays[scope] ?? []);
export const ledgerOf = (o: Outcome, scope: 'cash' | ID): DailyLedger | undefined => (scope === 'cash' ? o.cash : o.accounts[scope]);

/** A ledger entry that is (or comes from) a what-if change: a record the scenario created, or an occurrence it edited. */
export function isWhatIfEntry(e: Pick<LedgerEntry, 'txId' | 'occurrence'>, marks: ScenarioMarks): boolean {
  if (e.txId && [...marks.createdIds.values()].some((ids) => ids.includes(e.txId!))) return true;
  return !!e.occurrence && marks.editedOccurrences.has(occurrenceKeyOf(e.occurrence.recurringId, e.occurrence.originalDate));
}

/**
 * Start of today in both versions, read from the engine's own ledgers (a change posted today is already in today's
 * starting balance, not a separate entry). `whatIfToday` = the changes dated today that are counted at once.
 */
export function todayStart(r: Extract<SimulationResult, { ok: true }>, scope: 'cash' | ID, edits: readonly ScenarioEdit[], today: ISODate) {
  const b = ledgerOf(r.baseline, scope)?.days.find((d) => d.date === today);
  const a = ledgerOf(r.scenario, scope)?.days.find((d) => d.date === today);
  // only changes dated today that touch this scope: the account itself, or for all cash any spendable account (review F3)
  const accounts = r.baseline.input.accounts;
  const inScope = (id: ID) => (scope === 'cash' ? accounts.some((a) => a.id === id && isCashAccount(a, r.baseline.input.baseCurrency)) : id === scope);
  const whatIfToday = edits.filter((e) => (e.kind === 'transfer' ? e.date === today && (inScope(e.fromAccountId) || inScope(e.toAccountId)) : (e.kind === 'purchase' || e.kind === 'income') && e.date === today && inScope(e.accountId))).length;
  return { before: b?.startCents ?? null, after: a?.startCents ?? null, whatIfToday };
}

/** Warning changes with the attribution wording of D6 ("Involves a what-if change"; never a claim of certainty). */
export function warningChanges(r: Extract<SimulationResult, { ok: true }>): { added: (WarningChange & { involvesWhatIf: boolean })[]; removed: Warning[]; changed: { before: Warning; after: Warning; involvesWhatIf: boolean }[] } {
  return {
    added: r.diff.warnings.added.map((w) => ({ ...w, involvesWhatIf: w.scenarioGenerated })),
    removed: r.diff.warnings.removed,
    changed: r.diff.warnings.changed.map((c) => ({ before: c.before, after: c.after, involvesWhatIf: c.scenarioGenerated })),
  };
}

/** Day details for one version: the engine's own explanation, from that version's own input and forecast (D4). */
export function whatIfDayExplanation(o: Outcome, scope: 'cash' | ID, date: ISODate): Explanation | null {
  const ledger = ledgerOf(o, scope);
  return ledger ? ledgerDayExplanation(o.input, ledger, date, { forecast: o.forecast }) : null;
}

/** Short spoken summary for the live region after a calculation (engine values, formatted). */
export function resultAnnouncement(r: Extract<SimulationResult, { ok: true }>, currency: string): string {
  const s = r.diff.safeToSpend;
  const dir = s.deltaCents === 0 ? tr('unchanged', 'sin cambios') : tr(`${s.deltaCents > 0 ? 'up' : 'down'} ${formatCents(Math.abs(s.deltaCents), currency)}`, `${s.deltaCents > 0 ? 'sube' : 'baja'} ${formatCents(Math.abs(s.deltaCents), currency)}`);
  return tr(`With these changes, Safe to Spend would be ${formatCents(s.cents.after, currency)}, ${dir}.`, `Con estos cambios, Disponible para gastar sería ${formatCents(s.cents.after, currency)}, ${dir}.`);
}
