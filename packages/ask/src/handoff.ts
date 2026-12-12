import { tr, onLocale } from '@clarity/shared';
import { engineInput, occurrenceChoices, validateScenario, type ScenarioEdit } from '@clarity/data';
import { planningWindowEnd } from '@clarity/engine';
import type { Cents, ID, ISODate, WorkspaceData } from '@clarity/shared';
import { MAX_QUESTION_LENGTH } from './interpret';
import type { AsOf, Response } from './types';

/**
 * Phase 7D: handoffs from an Ask answer to an existing screen, which opens with the resolved values filled in for the
 * user to review. Nothing is saved, added or calculated by the handoff itself:
 *  - Capture: the original sentence goes into Capture's text box; the user presses Read and approves the drafts.
 *  - What-if: the existing change form opens filled in; the user presses its Add change button.
 *  - Can I afford?: the existing screen opens with the amount, date and account Ask resolved; it shows its own verdict.
 * Handoffs live only in memory, for one navigation, scoped to the open workspace (see the apps' state/ask.tsx).
 */
export type Handoff =
  | { kind: 'capture'; text: string }
  /** Only the operations Ask resolves (never a transfer, never more than one change). */
  | { kind: 'what_if'; edit: Extract<ScenarioEdit, { kind: 'purchase' | 'income' | 'skip' | 'move' | 'setAmount' }> }
  /** Only what Ask resolved; a missing field is left for the user (never a default made up from the question). */
  | { kind: 'afford'; amountCents?: Cents; date?: ISODate; accountId?: ID };

export interface PendingHandoff {
  handoff: Handoff;
  /** The answer's calculation date and workspace revision: the handoff is valid only while both are unchanged. */
  asOf: AsOf;
}

const HANDOFF_UI__ = () => ({
  capture: tr('Open Capture', 'Abrir Capture'),
  what_if: tr('Open What-if', 'Abrir Simulación'),
  afford: tr('Open Can I afford?', 'Abrir ¿Me alcanza?'),
  note: tr('Opens with this information filled in for you to review. Nothing is saved automatically.', 'Se abre con esta información ya llenada para que la revises. No se guarda nada automáticamente.'),
  stale: tr('Your data or the date has changed since this answer, so its details can’t be carried over. Ask the question again.', 'Tus datos o la fecha cambiaron desde esta respuesta, así que sus detalles no se pueden pasar. Vuelve a hacer la pregunta.'),
  invalid: tr('Some of this answer’s details are no longer valid (an account or scheduled payment changed), so they can’t be carried over. Ask the question again.', 'Algunos detalles de esta respuesta ya no son válidos (cambió una cuenta o un pago programado), así que no se pueden pasar. Vuelve a hacer la pregunta.'),
});
export let HANDOFF_UI = HANDOFF_UI__();

/** The handoff an Ask response offers, if any (built only from its own resolved query or text). */
export function handoffOf(r: Response): PendingHandoff | null {
  if (r.type === 'capture_handoff') {
    const a = r.actions.find((x) => x.kind === 'open_capture');
    return a && a.kind === 'open_capture' ? { handoff: { kind: 'capture', text: a.text }, asOf: r.asOf } : null;
  }
  if (r.type !== 'answer') return null;
  if (r.query.intent === 'what_if') {
    if (r.query.edits.length !== 1) return null; // Ask never builds more than one change
    const e = r.query.edits[0]!;
    if (e.kind === 'transfer') return null;
    // the user's own wording is never invented: purchases and income get no label (the form leaves "What is it?" empty)
    const edit = e.kind === 'purchase' || e.kind === 'income'
      ? { id: e.id, kind: e.kind, accountId: e.accountId, date: e.date, amountCents: e.amountCents, label: '' }
      : e;
    return { handoff: { kind: 'what_if', edit }, asOf: r.asOf };
  }
  if (r.query.intent === 'afford') {
    const q = r.query;
    return { handoff: { kind: 'afford', amountCents: q.amountCents, date: q.date, accountId: q.accountId }, asOf: r.asOf };
  }
  return null;
}

export type HandoffCheck = { ok: true; handoff: Handoff } | { ok: false; reason: 'stale' | 'invalid' };

/**
 * Checked immediately before navigating and again when the destination opens: the workspace and date must be the ones
 * the answer was calculated for, and every referenced account or scheduled payment must still be valid for the
 * destination's own form. Anything else is rejected (the user is asked to ask again), never adjusted.
 */
export function checkHandoff(p: PendingHandoff, now: { data: WorkspaceData; today: ISODate; revision: string | null }): HandoffCheck {
  if (p.asOf.revision !== now.revision || p.asOf.today !== now.today) return { ok: false, reason: 'stale' };
  const { data, today } = now;
  const base = data.settings.baseCurrency;
  const accountOk = (id: ID) => { const a = data.accounts.find((x) => x.id === id); return !!a && !a.archived && a.currency === base; };
  const centsOk = (c: unknown) => typeof c === 'number' && Number.isSafeInteger(c) && c > 0;
  const h = p.handoff;
  if (h.kind === 'capture') {
    return h.text.trim() && h.text.length <= MAX_QUESTION_LENGTH ? { ok: true, handoff: h } : { ok: false, reason: 'invalid' };
  }
  if (h.kind === 'afford') {
    if (h.amountCents !== undefined && !centsOk(h.amountCents)) return { ok: false, reason: 'invalid' };
    if (h.date !== undefined && h.date < today) return { ok: false, reason: 'invalid' };
    if (h.accountId !== undefined && !accountOk(h.accountId)) return { ok: false, reason: 'invalid' };
    return { ok: true, handoff: h };
  }
  const e = h.edit;
  const windowEnd = planningWindowEnd(engineInput(data, today));
  if (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount') {
    // the form's own scheduled-item list: an occurrence it can't show is never handed over
    const listed = occurrenceChoices(data, today, []).some((o) => o.recurringId === e.recurringId && o.originalDate === e.originalDate);
    if (!listed) return { ok: false, reason: 'invalid' };
    if (e.kind === 'move' && (e.newDate < today || e.newDate > windowEnd)) return { ok: false, reason: 'invalid' };
    if (e.kind === 'setAmount' && !(Number.isSafeInteger(e.amountCents) && e.amountCents >= 0)) return { ok: false, reason: 'invalid' };
  } else if (!accountOk(e.accountId) || !centsOk(e.amountCents) || e.date < today || e.date > windowEnd) {
    return { ok: false, reason: 'invalid' };
  }
  if (validateScenario(data, today, [e]).length) return { ok: false, reason: 'invalid' };
  return { ok: true, handoff: h };
}

/** Capture's text box after a handoff: the sentence as it was asked; text already in the box is kept, above it. */
export function captureTextWith(existing: string, sentence: string): string {
  return existing.trim() ? `${existing.replace(/\s+$/, '')}\n${sentence}` : sentence;
}

/** Shown on a destination screen opened from Ask, beside the filled-in fields. */
const HANDOFF_FILLED__ = () => (tr('Filled in from Ask Clarity for you to review. Nothing has been saved.', 'Lo llenó Clarity a partir de tu pregunta para que lo revises. No se ha guardado nada.'));
export let HANDOFF_FILLED = HANDOFF_FILLED__();

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  HANDOFF_UI = HANDOFF_UI__();
  HANDOFF_FILLED = HANDOFF_FILLED__();
});
