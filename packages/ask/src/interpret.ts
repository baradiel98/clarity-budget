import { findAmounts } from '@clarity/capture';
import { INTENT_RULES, looksLikeEntry, matchIntent, type IntentId } from './intents';
import { parsePeriod } from './period';
import { forRules } from './spanish';
import type { AskRequest } from './resolve';

/**
 * Phase 7A: the interpreter turns words into an AskRequest: which question type, by a fixed rule table. It reads no
 * amounts or names into the request: those are resolved later, on the device, against the user's own records.
 *
 * The interface mirrors Capture's (`runsOn`), so a different interpreter could be added later; whatever it returns is
 * untrusted and goes through `parseQuery`, which accepts only a known question type. No such interpreter exists, and
 * none is planned without an owner decision.
 */
export interface AskInterpreter {
  readonly id: string;
  readonly runsOn: 'device';
  interpret(text: string, today: string): unknown;
}

export const MAX_QUESTION_LENGTH = 500;

export const localAskInterpreter: AskInterpreter = {
  id: 'clarity-ask-local-v1',
  runsOn: 'device',
  interpret(text: string, today: string): unknown {
    const original = text.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION_LENGTH);
    if (!original) return { v: 1, intent: 'unknown', rule: 'empty', text: original };
    // Phase 20b: a Spanish question is read through its English wording (names unchanged); see spanish.ts
    const t = forRules(original).slice(0, MAX_QUESTION_LENGTH);
    const pp = parsePeriod(t, today, 'past');
    const hasAmount = findAmounts(t, [...pp.matches, ...pp.unresolved]).length > 0;
    // a record goes to Capture exactly as the person wrote it
    if (looksLikeEntry(t, hasAmount)) return { v: 1, intent: 'capture', rule: 'entry', text: original };
    const rule = matchIntent(t);
    if (!rule) return { v: 1, intent: 'unknown', rule: 'none', text: t };
    return { v: 1, intent: rule.intent, rule: rule.id, text: t, ...(rule.params ? { params: rule.params } : {}) };
  },
};

const KNOWN: ReadonlySet<string> = new Set<IntentId>(['capture', ...INTENT_RULES.map((r) => r.intent)]);

export type ParsedRequest = { ok: true; request: AskRequest } | { ok: false; reason: 'unknown' | 'invalid' };

/** Validates untrusted interpreter output: only a known question type, plain text, known parameters. */
export function parseQuery(raw: unknown): ParsedRequest {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'invalid' };
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.text !== 'string' || typeof r.rule !== 'string' || typeof r.intent !== 'string') return { ok: false, reason: 'invalid' };
  if (r.text.length > MAX_QUESTION_LENGTH) return { ok: false, reason: 'invalid' };
  if (r.intent === 'unknown') return { ok: false, reason: 'unknown' };
  if (!KNOWN.has(r.intent)) return { ok: false, reason: 'invalid' };
  const params: AskRequest['params'] = {};
  if (r.params !== undefined) {
    if (!r.params || typeof r.params !== 'object') return { ok: false, reason: 'invalid' };
    const p = r.params as Record<string, unknown>;
    for (const k of Object.keys(p)) if (k !== 'insight' && k !== 'by' && k !== 'direction') return { ok: false, reason: 'invalid' };
    if (p.insight !== undefined) { if (!['recurring', 'spending', 'unusual', 'duplicates'].includes(p.insight as string)) return { ok: false, reason: 'invalid' }; params.insight = p.insight as never; }
    if (p.by !== undefined) { if (!['category', 'payee', 'account'].includes(p.by as string)) return { ok: false, reason: 'invalid' }; params.by = p.by as never; }
  }
  return { ok: true, request: { v: 1, intent: r.intent as IntentId, rule: r.rule, text: r.text, ...(Object.keys(params).length ? { params } : {}) } };
}
