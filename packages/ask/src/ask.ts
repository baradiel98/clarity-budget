import { onLocale, tr } from '@clarity/shared';
import type { InsightStates } from '@clarity/insights';
import { execute } from './execute';
import { SUPPORTED_EXAMPLES } from './intents';
import { localAskInterpreter, parseQuery, type AskInterpreter } from './interpret';
import { resolve } from './resolve';
import type { AsOf, AskContext, Query, Response } from './types';
import { validateResponse } from './validate';
import { CAPTURE, UNSUPPORTED } from './wording';

/**
 * Phase 7A: Ask Clarity, end to end: interpret → parseQuery → resolve → execute → validateResponse.
 * Pure and read-only: it never writes to the workspace, keeps no history and makes no network request. An answer that
 * fails validation is never returned; an honest message takes its place.
 */
export interface AskOptions {
  interpreter?: AskInterpreter;
  /** Insight states to apply (demo mode passes its session states; otherwise the saved ones are used). */
  insightStates?: InsightStates;
}

export let NOT_VERIFIED = '';
onLocale(() => {
  NOT_VERIFIED = tr('Clarity couldn’t verify this answer against your records, so it isn’t shown. Try asking in another way.', 'Clarity no pudo verificar esta respuesta con tus registros, así que no se muestra. Intenta preguntar de otra forma.');
});

export function ask(text: string, ctx: AskContext, opts: AskOptions = {}): Response {
  const asOf: AsOf = { today: ctx.today, revision: ctx.revision };
  const raw = (opts.interpreter ?? localAskInterpreter).interpret(text, ctx.today);
  const parsed = parseQuery(raw);
  if (!parsed.ok) return checked({ type: 'unsupported', asOf, message: UNSUPPORTED, examples: SUPPORTED_EXAMPLES }, ctx);
  if (parsed.request.intent === 'capture') {
    return checked({ type: 'capture_handoff', asOf, message: CAPTURE, actions: [{ kind: 'open_capture', label: tr('Open Clarity Capture', 'Abrir Clarity Capture'), text: parsed.request.text }] }, ctx);
  }
  const r = resolve(parsed.request, ctx);
  if (r.kind === 'response') return checked(r.response, ctx);
  return answer(r.query, ctx, opts);
}

/** Answers a structured query (e.g. a clarification option the user picked). */
export function answer(query: Query, ctx: AskContext, opts: AskOptions = {}): Response {
  return checked(execute(query, ctx, opts.insightStates ? { insightStates: opts.insightStates } : {}), ctx);
}

function checked(r: Response, ctx: AskContext): Response {
  const v = validateResponse(r, ctx.data);
  if (v.ok) return r;
  return { type: 'unsupported', asOf: r.asOf, message: NOT_VERIFIED, examples: SUPPORTED_EXAMPLES };
}
