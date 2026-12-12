import { engineInput } from '@clarity/data';
import { buildDailyLedger, buildDashboard, computeSafeToSpend, ledgerDayExplanation, type Explanation } from '@clarity/engine';
import { formatCents, formatShortDate, type ISODate, type WorkspaceData, tr, onLocale } from '@clarity/shared';
import type { AnswerResponse, Evidence, Fact, Line, Response, SuggestedAction } from './types';

/**
 * Phase 7C: presentation helpers shared by the web (7B) and mobile (7C) Ask screens, so both show the same wording,
 * records, actions and explanations for the same answer. Nothing here calculates a financial figure: amounts come from
 * the response's Facts or from the records themselves, and explanations from the engine's existing functions.
 */
const ASK_UI__ = () => ({
  title: tr('Ask Clarity', 'Pregúntale a Clarity'),
  intro: tr('Questions about your records, schedule and forecast, answered on this device with the same calculations as the rest of Clarity. It understands a fixed set of questions, and each question is answered on its own.', 'Preguntas sobre tus registros, programación y pronóstico, respondidas en este dispositivo con los mismos cálculos que el resto de Clarity. Entiende un conjunto fijo de preguntas, y cada pregunta se responde por separado.'),
  /** Supported question types only, worded so they make sense for any workspace (no payee or category names). */
  suggestions: [
    tr('What is my Safe to Spend?', '¿Cuánto tengo disponible para gastar?'),
    tr('What bills are due this week?', '¿Qué facturas vencen esta semana?'),
    tr('How much did I spend last month?', '¿Cuánto gasté el mes pasado?'),
    tr('How is my budget this month?', '¿Cómo va mi presupuesto este mes?'),
    tr('What is my lowest projected balance?', '¿Cuál es mi saldo proyectado más bajo?'),
    tr('Is there any unusual activity?', '¿Hay actividad inusual?'),
  ],
  staleData: tr('Your data has changed since this answer was calculated, so it may be out of date.', 'Tus datos cambiaron desde que se calculó esta respuesta, así que puede estar desactualizada.'),
  staleDay: tr('The date has changed since this answer was calculated, so it may be out of date.', 'La fecha cambió desde que se calculó esta respuesta, así que puede estar desactualizada.'),
  whatIf: tr('Hypothetical. Nothing was saved.', 'Hipotético. No se guardó nada.'),
  clarifyBadge: tr('Needs more detail', 'Necesita más detalle'),
  clarifyNoOptions: tr('Ask again with more detail.', 'Vuelve a preguntar con más detalle.'),
  unsupportedBadge: tr('Not answered', 'Sin respuesta'),
  unsupportedHint: tr('Questions Clarity can answer include:', 'Algunas preguntas que Clarity puede responder:'),
  captureBadge: tr('Not a question', 'No es una pregunta'),
  captureNote: tr('Nothing was recorded. Ask Clarity never adds or changes transactions.', 'No se registró nada. Las preguntas a Clarity nunca agregan ni cambian movimientos.'),
  goToCapture: tr('Go to Clarity Capture', 'Ir a Clarity Capture'),
  figures: (n: number) => tr(`Figures in this answer (${n})`, `Cifras de esta respuesta (${n})`),
  records: (n: number) => tr(`Show records (${n})`, `Mostrar registros (${n})`),
  askAgain: tr('Ask again', 'Preguntar de nuevo'),
  cleared: tr('Answers cleared.', 'Respuestas borradas.'),
});
export let ASK_UI = ASK_UI__();

/** A line as plain text (amounts formatted from the Facts), for announcements and accessibility labels. */
export function lineText(line: Line, facts: readonly Fact[]): string {
  return line.map((s) => (typeof s === 'string' ? s : 'fact' in s ? (() => { const f = facts.find((x) => x.id === s.fact); return f ? formatCents(f.cents, f.currency) : ''; })() : s.name)).join('');
}

/** What a screen reader announces when a new response arrives. */
export function askAnnouncement(r: Response): string {
  if (r.type === 'answer') return tr(`Answer: ${lineText(r.headline, r.facts)}`, `Respuesta: ${lineText(r.headline, r.facts)}`);
  if (r.type === 'clarify') return tr(`Clarity needs more detail: ${r.question}`, `Clarity necesita más detalle: ${r.question}`);
  if (r.type === 'capture_handoff') return tr(`Not a question: ${r.message}`, `No es una pregunta: ${r.message}`);
  return tr(`Not answered: ${r.message}`, `Sin respuesta: ${r.message}`);
}

export interface RecordRow { key: string; title: string; meta: string; cents?: number; currency?: string; missing?: boolean }

/** The records behind an answer (transactions and scheduled dates), as they are now; deleted ones are said to be gone. */
export function evidenceRecords(evidence: readonly Evidence[], data: Pick<WorkspaceData, 'transactions' | 'accounts' | 'recurring' | 'settings'>, asOfToday: ISODate): RecordRow[] {
  const tx = new Map(data.transactions.map((t) => [t.id, t]));
  const acc = new Map(data.accounts.map((a) => [a.id, a]));
  const rec = new Map(data.recurring.map((r) => [r.id, r]));
  const out: RecordRow[] = [];
  for (const e of evidence) {
    if (e.kind === 'transaction') {
      const t = tx.get(e.id);
      if (!t) { out.push({ key: `t:${e.id}`, title: tr('A record that is no longer in Clarity', 'Un registro que ya no está en Clarity'), meta: tr('Deleted or changed since this answer', 'Eliminado o cambiado desde esta respuesta'), missing: true }); continue; }
      const a = acc.get(t.accountId);
      const status = t.date > asOfToday ? tr('Planned', 'Planeado') : t.status === 'pending' ? tr('Pending', 'Pendiente') : tr('Recorded', 'Registrado');
      out.push({ key: `t:${t.id}`, title: t.merchant || (t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción')), meta: `${formatShortDate(t.date)} · ${a?.name ?? 'Account'} · ${status}`, cents: t.amountCents, currency: a?.currency ?? data.settings.baseCurrency });
    } else if (e.kind === 'occurrence' || e.kind === 'scheduled_item') {
      const item = rec.get(e.recurringId);
      if (!item) { out.push({ key: `o:${e.recurringId}:${e.kind === 'occurrence' ? e.originalDate : ''}`, title: tr('A scheduled item that is no longer in Clarity', 'Un elemento programado que ya no está en Clarity'), meta: tr('Deleted since this answer', 'Eliminado desde esta respuesta'), missing: true }); continue; }
      out.push(e.kind === 'occurrence'
        ? { key: `o:${e.recurringId}:${e.originalDate}`, title: item.name, meta: tr(`Scheduled · due ${formatShortDate(e.originalDate)}`, `Programado · vence el ${formatShortDate(e.originalDate)}`) }
        : { key: `s:${e.recurringId}`, title: item.name, meta: tr('Scheduled item', 'Elemento programado') });
    }
  }
  return out;
}

export type ExplainTarget = Extract<Evidence, { kind: 'explanation' }>['target'];

/** The existing explanation an answer refers to, calculated now from the same engine functions as the rest of the app. */
export function explanationFor(target: ExplainTarget, data: WorkspaceData, today: ISODate): Explanation | null {
  const input = engineInput(data, today);
  if (target === 'safe_to_spend') return computeSafeToSpend(input).explanation;
  if (target === 'month_end') return buildDashboard(input).monthEnd.explanation;
  const ledger = buildDailyLedger(input, target.scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: target.scope.accountId });
  return ledgerDayExplanation(input, ledger, target.day);
}

/** Actions a screen can offer now (Phase 7D handoffs — What-if, Can I afford this?, Capture with text — are never included). */
export type WorkingAction = Exclude<SuggestedAction, { kind: 'open_what_if' | 'open_afford' | 'open_capture' }>;

/**
 * Only actions that work on this platform:
 *  - "Why this number?" only when the answer is current and its own evidence names that explanation;
 *  - Transactions only when the platform can show the same filter (`transactionsLink`: 'filtered' = from/to/category/text,
 *    without accounts, as the web screen reads them; 'none' = no link);
 *  - Planning, Insights and Backup.
 */
export function workingActions(r: AnswerResponse, stale: boolean, opts: { transactionsLink: 'filtered' | 'none' }): WorkingAction[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return r.actions.filter((a): a is WorkingAction => {
    if (a.kind === 'open_explain') return !stale && r.evidence.some((e) => e.kind === 'explanation' && same(e.target, a.target));
    if (a.kind === 'open_transactions') return opts.transactionsLink === 'filtered' && !a.filter.account;
    return a.kind === 'open_planning' || a.kind === 'open_insights' || a.kind === 'open_backup';
  });
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  ASK_UI = ASK_UI__();
});
