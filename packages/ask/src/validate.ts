import { scheduleDates } from '@clarity/engine';
import type { ISODate, Transaction, WorkspaceData } from '@clarity/shared';
import { averageCents } from './queries';
import { BASIS_LABEL, type ComponentRule, type Line, type Response } from './types';

/**
 * Phase 7A: response integrity. Run on every answer before it is shown (ask() replaces an answer that fails with an
 * honest "couldn't verify" message) and in the tests. It checks that:
 *  - every amount shown is a structured Fact (template text, caveats and labels contain no money);
 *  - every Fact has integer cents, a currency, a basis and a source, and the answer never mixes currencies;
 *  - every evidence reference resolves to a transaction, a scheduled item or one of its scheduled dates, or an account;
 *  - every total that claims a complete list of components adds up, each component re-derived from the record itself;
 *  - derived figures (differences, averages) match the facts they come from;
 *  - nothing claims that something was saved, recorded, paid or moved: Ask only suggests navigation or pre-filling.
 */
export interface Validation { ok: boolean; issues: string[] }

/** Money written as text: a currency symbol or code next to a number, or a number with cents. */
const MONEY_TEXT = /[$€£¥]\s?\d|\b(?:USD|EUR|GBP|MXN|CAD|AUD|JPY)\s?\d|\d[\d,]*\.\d{2}\b/;
/** Claims that an action was completed (Ask never performs one). */
const DONE_CLAIM = /\b(?:i(?:'ve|’ve| have)?|ask clarity(?: has)?|clarity has)\s+(?:just\s+)?(?:saved|recorded|added|created|paid|moved|transferred|deleted|scheduled|updated|changed|skipped)\b|\b(?:has|have) been\s+(?:saved|recorded|added|created|paid|moved|transferred|deleted|scheduled|updated|changed|skipped)\b|\b(?:is|are) now\s+(?:saved|recorded|added|scheduled|paid)\b|\b(?:was|were)\s+(?:saved|recorded|created|deleted)\b|^\s*(?:done|completed)\b/i;
// Phase 20b: the same claims in Spanish ("He guardado…", "Se registró…", "Listo."), never after "no" ("No se guardó nada")
const DONE_VERB_ES = '(?:guard|registr|agreg|cre|pag|mov|transfer|elimin|program|actualiz|cambi|omit)';
const DONE_CLAIM_ES = new RegExp([
  `(?<![\\p{L}])(?:he|hemos|ya|clarity ha|clarity ya ha)\\s+(?:ya\\s+)?${DONE_VERB_ES}(?:ado|ido)(?![\\p{L}])`,
  `(?<![\\p{L}])(?:ha|han) sido\\s+${DONE_VERB_ES}(?:ad|id)[oa]s?(?![\\p{L}])`,
  `(?<![\\p{L}])(?:ya\\s+(?:está|están|quedó|quedaron)|quedó|quedaron)\\s+(?:guardad|registrad|agregad|programad|pagad)[oa]s?(?![\\p{L}])`,
  `(?<![\\p{L}])(?:clarity|ya)\\s+(?:guardó|registró|agregó|creó|pagó|movió|transfirió|eliminó|programó|actualizó|cambió|omitió)(?![\\p{L}])`,
  // like "was saved/recorded/created/deleted": not after "no", and not other verbs ("se omitió" = "was skipped" is allowed in English too)
  `(?<!(?:^|[^\\p{L}])no\\s)(?<![\\p{L}])se\\s+(?:guardó|registró|creó|eliminó)(?![\\p{L}])`,
  `^\\s*(?:listo|hecho|completado)(?![\\p{L}])`,
].join('|'), 'iu');
const SAFE_PHRASES = [/nothing was saved/gi, /was calculated on a temporary copy/gi, /no se guardó nada/gi, /se calculó en una copia temporal/gi];

function claimsDone(text: string): boolean {
  let t = text;
  for (const re of SAFE_PHRASES) t = t.replace(re, '');
  return DONE_CLAIM.test(t) || DONE_CLAIM_ES.test(t);
}

/** What a transaction adds to a total under a rule, from the record itself; null when the rule doesn't apply to it. */
export function componentOf(t: Transaction, rule: ComponentRule): number | null {
  if (rule === 'amount') return t.amountCents;
  if (rule === 'income') return t.kind === 'income' ? t.amountCents : null;
  if (rule === 'spending') return t.kind === 'expense' || t.kind === 'refund' ? -t.amountCents : null;
  if (t.kind !== 'expense' && t.kind !== 'refund') return null;
  if (t.splits && t.splits.length) {
    const parts = t.splits.filter((s) => s.categoryId === rule.category);
    return parts.length ? parts.reduce((a, s) => a - s.amountCents, 0) : null;
  }
  return t.categoryId === rule.category ? -t.amountCents : null;
}

export function validateResponse(r: Response, data: WorkspaceData): Validation {
  const issues: string[] = [];
  if (!r.asOf || !/^\d{4}-\d{2}-\d{2}$/.test(r.asOf.today) || !('revision' in r.asOf)) issues.push('missing calculation date or revision');
  const text = (s: string, where: string) => {
    if (MONEY_TEXT.test(s)) issues.push(`${where}: money written as text: “${s}”`);
    if (claimsDone(s)) issues.push(`${where}: claims an action was completed: “${s}”`);
  };
  if (r.type === 'clarify') {
    text(r.question, 'question');
    for (const o of r.options) { text(o.label, 'option'); if (!o.query || typeof o.query.intent !== 'string') issues.push('option without a query'); }
    return { ok: issues.length === 0, issues };
  }
  if (r.type === 'unsupported') {
    text(r.message, 'message');
    return { ok: issues.length === 0, issues };
  }
  if (r.type === 'capture_handoff') {
    text(r.message, 'message');
    if (r.actions.some((a) => a.kind !== 'open_capture')) issues.push('a Capture handoff may only open Capture');
    return { ok: issues.length === 0, issues };
  }

  const txById = new Map(data.transactions.map((t) => [t.id, t]));
  const accCur = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const facts = new Map<string, (typeof r.facts)[number]>();
  for (const f of r.facts) {
    if (facts.has(f.id)) issues.push(`duplicate fact id ${f.id}`);
    facts.set(f.id, f);
    if (!Number.isSafeInteger(f.cents)) issues.push(`fact ${f.id}: not integer cents`);
    if (!f.currency) issues.push(`fact ${f.id}: no currency`);
    if (!(f.basis in BASIS_LABEL)) issues.push(`fact ${f.id}: unknown basis`);
    if (!f.source) issues.push(`fact ${f.id}: no source`);
    if (r.currency === null) issues.push(`fact ${f.id}: the answer has no currency`);
    else if (f.currency !== r.currency && !f.separateCurrency) issues.push(`fact ${f.id}: ${f.currency} in a ${r.currency} answer`);
  }
  const line = (l: Line, where: string) => {
    for (const s of l) {
      if (typeof s === 'string') text(s, where);
      else if ('fact' in s) { if (!facts.has(s.fact)) issues.push(`${where}: refers to a missing fact ${s.fact}`); }
      else if (typeof s.name !== 'string') issues.push(`${where}: bad name`);
    }
  };
  line(r.headline, 'headline');
  r.lines.forEach((l, i) => line(l, `line ${i + 1}`));
  r.caveats.forEach((c) => text(c, 'caveat'));
  for (const a of r.actions) {
    text(a.label, 'action');
    if (!['open_what_if', 'open_afford', 'open_capture', 'open_transactions', 'open_explain', 'open_planning', 'open_insights', 'open_backup'].includes(a.kind)) issues.push(`unknown action ${a.kind}`);
  }
  // every fact the answer carries is shown somewhere (no hidden figures)
  const shown = new Set([r.headline, ...r.lines].flat().filter((s): s is { fact: string } => typeof s === 'object' && 'fact' in s).map((s) => s.fact));
  for (const f of r.facts) if (!shown.has(f.id)) issues.push(`fact ${f.id} (${f.label}) is never shown`);

  // evidence
  const evidenceTx = new Set<string>();
  for (const e of r.evidence) {
    if (e.kind === 'transaction') { if (!txById.has(e.id)) issues.push(`evidence: transaction ${e.id} doesn't exist`); evidenceTx.add(e.id); }
    else if (e.kind === 'occurrence' || e.kind === 'scheduled_item') {
      const item = data.recurring.find((x) => x.id === e.recurringId);
      if (!item) issues.push(`evidence: scheduled item ${e.recurringId} doesn't exist`);
      else if (e.kind === 'occurrence' && !scheduleDates(item.schedule, e.originalDate, e.originalDate).includes(e.originalDate)) issues.push(`evidence: ${item.name} isn't scheduled on ${e.originalDate}`);
    } else if (e.kind === 'insight') { if (!e.key) issues.push('evidence: empty insight key'); }
    else if (typeof e.target === 'object' && e.target.scope.kind === 'account' && !accCur.has(e.target.scope.accountId)) issues.push('evidence: explanation for a missing account');
  }

  // totals with their complete list of components
  for (const rec of r.reconciliations) {
    const f = facts.get(rec.factId);
    if (!f) { issues.push(`reconciliation for missing fact ${rec.factId}`); continue; }
    let sum = 0;
    for (const c of rec.components) {
      const t = txById.get(c.transactionId);
      if (!t) { issues.push(`component ${c.transactionId} doesn't exist`); continue; }
      if (!evidenceTx.has(t.id)) issues.push(`component ${t.id} isn't listed as evidence`);
      if (accCur.get(t.accountId) !== f.currency) issues.push(`component ${t.id} is in another currency than ${f.label}`);
      const derived = componentOf(t, rec.rule);
      if (derived === null) issues.push(`component ${t.id} doesn't count under this rule`);
      else if (derived !== c.cents) issues.push(`component ${t.id}: ${c.cents} but the record gives ${derived}`);
      sum += c.cents;
    }
    if (sum !== f.cents) issues.push(`${f.label}: components add up to ${sum}, the figure is ${f.cents}`);
  }
  for (const f of r.facts) {
    const d = f.derivedFrom;
    if (!d) continue;
    if (d.op === 'difference') {
      const a = facts.get(d.minuend); const b = facts.get(d.subtrahend);
      if (!a || !b || a.currency !== b.currency || a.currency !== f.currency) issues.push(`${f.label}: difference of missing or mixed-currency facts`);
      else if (a.cents - b.cents !== f.cents) issues.push(`${f.label}: ${a.cents} − ${b.cents} isn't ${f.cents}`);
    } else {
      const tot = facts.get(d.total);
      if (!tot || tot.currency !== f.currency) issues.push(`${f.label}: average of a missing fact`);
      else if (averageCents(tot.cents, d.count) !== f.cents) issues.push(`${f.label}: average doesn't match`);
    }
  }
  return { ok: issues.length === 0, issues };
}

/** An answer is out of date once the workspace has changed (another revision) or the day has changed. */
export function isStale(r: Response, current: { revision: string | null; today: ISODate }): boolean {
  return r.asOf.revision !== current.revision || r.asOf.today !== current.today;
}
