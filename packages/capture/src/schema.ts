import { isValidISO, type ISODate, tr } from '@clarity/shared';
import type { CaptureItem, TxInput } from '@clarity/data';
import type { CaptureContext, CaptureDraft, DraftKind, DraftSplit, IssueCode, TransferRole } from './types';
import { chosenReturnOf, draftOccurrenceLink, draftReturnOptions, reviewDraft } from './review';

/**
 * Interpreter output is untrusted (today it is the local interpreter; later it could be a cloud model).
 * Every field is checked here before anything is shown as a draft:
 * - wrong types are rejected;
 * - unknown category or account ids are dropped (and then flagged by review);
 * - amounts must be positive whole cents.
 */
export type ParseResult = { ok: true; drafts: CaptureDraft[] } | { ok: false; error: string };

const KINDS: readonly DraftKind[] = ['expense', 'income', 'refund', 'transfer'];
const ROLES: readonly TransferRole[] = ['transfer', 'card_payment', 'savings'];
const MAX_DRAFTS = 50;
const MAX_TEXT = 200;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max = MAX_TEXT): string | null => (typeof x === 'string' ? x.slice(0, max) : null);
const cents = (x: unknown): number | null => (typeof x === 'number' && Number.isSafeInteger(x) && x > 0 ? x : null);

export function parseDrafts(raw: unknown, ctx: CaptureContext): ParseResult {
  if (!isObj(raw) || !Array.isArray(raw.drafts)) return { ok: false, error: tr('The interpreter returned something Clarity could not read.', 'El intérprete devolvió algo que Clarity no pudo leer.') };
  if (raw.drafts.length > MAX_DRAFTS) return { ok: false, error: tr(`That is more than ${MAX_DRAFTS} items at once. Split it into smaller messages.`, `Son más de ${MAX_DRAFTS} elementos a la vez. Divídelo en mensajes más cortos.`) };
  const catIds = new Set(ctx.categories.filter((c) => !c.archived).map((c) => c.id));
  const acctIds = new Set(ctx.accounts.filter((a) => !a.archived).map((a) => a.id));
  const drafts: CaptureDraft[] = [];
  for (const [i, d] of raw.drafts.entries()) {
    if (!isObj(d)) return { ok: false, error: tr(`Item ${i + 1} is not valid.`, `El elemento ${i + 1} no es válido.`) };
    const kind = KINDS.includes(d.kind as DraftKind) ? (d.kind as DraftKind) : null;
    if (!kind) return { ok: false, error: tr(`Item ${i + 1} has an unknown type.`, `El elemento ${i + 1} tiene un tipo desconocido.`) };
    if (d.amountCents !== null && cents(d.amountCents) === null) return { ok: false, error: tr(`Item ${i + 1} has an invalid amount.`, `El elemento ${i + 1} tiene un monto no válido.`) };
    const date = d.date === null ? null : str(d.date, 10);
    if (date !== null && !isValidISO(date)) return { ok: false, error: tr(`Item ${i + 1} has an invalid date.`, `El elemento ${i + 1} tiene una fecha no válida.`) };
    const splitsRaw = Array.isArray(d.splits) ? d.splits : [];
    const splits: DraftSplit[] = [];
    for (const s of splitsRaw) {
      if (!isObj(s) || cents(s.amountCents) === null) return { ok: false, error: tr(`Item ${i + 1} has an invalid split.`, `El elemento ${i + 1} tiene una división no válida.`) };
      splits.push({ label: str(s.label) ?? '', amountCents: s.amountCents as number, categoryId: typeof s.categoryId === 'string' && catIds.has(s.categoryId) ? s.categoryId : null });
    }
    const acct = (x: unknown) => (typeof x === 'string' && acctIds.has(x) ? x : null);
    const catId = typeof d.categoryId === 'string' && catIds.has(d.categoryId) ? d.categoryId : null;
    drafts.push({
      id: str(d.id, 40) ?? `d${i + 1}`,
      kind,
      role: kind === 'transfer' ? (ROLES.includes(d.role as TransferRole) ? (d.role as TransferRole) : 'transfer') : null,
      amountCents: d.amountCents === null ? null : (d.amountCents as number),
      approximate: d.approximate === true,
      currency: (str(d.currency, 3) ?? ctx.currency).toUpperCase(),
      currencyWritten: d.currencyWritten === true,
      merchant: (str(d.merchant, 80) ?? '').trim(),
      merchantSource: d.merchantSource === 'description' ? 'description' : str(d.merchant) ? 'words' : null,
      date: date as ISODate | null,
      dateSource: (['words', 'carried', 'later', 'none'] as const).find((x) => x === d.dateSource) ?? (date ? 'none' : null),
      dateText: str(d.dateText, 60),
      dateAmbiguous: d.dateAmbiguous === true,
      categoryId: kind === 'transfer' ? null : catId,
      categorySource: catId ? ((['words', 'memory', 'rule', 'default'] as const).find((x) => x === d.categorySource) ?? 'rule') : null,
      categoryWords: str(d.categoryWords, 60),
      accountId: acct(d.accountId),
      accountSource: acct(d.accountId) ? ((['words', 'memory', 'rule', 'default'] as const).find((x) => x === d.accountSource) ?? 'default') : null,
      accountWords: str(d.accountWords, 60),
      toAccountId: kind === 'transfer' ? acct(d.toAccountId) : null,
      toAccountWords: str(d.toAccountWords, 60),
      splits: kind === 'expense' ? splits : [],
      kindUnclear: d.kindUnclear === true,
      sourceText: str(d.sourceText, 500) ?? '',
      acknowledged: [] as IssueCode[],
    });
  }
  return { ok: true, drafts };
}

/**
 * An approved draft → the same input manual entry uses. Returns null if anything still blocks it,
 * so a draft with open questions can never be saved.
 */
export function toTxInput(d: CaptureDraft, ctx: CaptureContext): TxInput | null {
  if (reviewDraft(d, ctx).some((i) => i.blocking)) return null;
  if (d.returnChoice && d.returnChoice !== 'separate') return null; // a return is recorded with toCaptureItem
  // Phase 4A.7: the user said it's separate income: the payments it could have been are kept on record
  const separateFrom = d.returnChoice === 'separate' ? draftReturnOptions(d, ctx).map((m) => m.txId) : [];
  const provenance = { source: 'capture' as const, rawDescription: d.sourceText.slice(0, 500), ...(separateFrom.length ? { separateFrom } : {}) };
  // Phase 9A: a scheduled payment this draft records (chosen, or a strong suggestion) is linked, so it isn't counted again
  const occ = draftOccurrenceLink(d, ctx).occurrence;
  const base = { accountId: d.accountId!, date: d.date!, amountCents: d.amountCents!, provenance, ...(occ ? { occurrenceRef: { recurringId: occ.recurringId, originalDate: occ.originalDate } } : {}) };
  if (d.kind === 'transfer') {
    const to = ctx.accounts.find((a) => a.id === d.toAccountId)!;
    const label = d.role === 'card_payment' ? tr(`Payment to ${to.name}`, `Pago a ${to.name}`) : tr(`Transfer to ${to.name}`, `Transferencia a ${to.name}`);
    return { ...base, kind: 'transfer', toAccountId: to.id, merchant: d.merchant.trim() || label, categoryId: null };
  }
  if (d.kind === 'expense' && d.splits.length) {
    return { ...base, kind: 'expense', merchant: d.merchant.trim(), categoryId: null, splits: d.splits.map((s) => ({ categoryId: s.categoryId!, amountCents: s.amountCents })) };
  }
  return { ...base, kind: d.kind, merchant: d.merchant.trim(), categoryId: d.categoryId };
}

/**
 * Phase 4A.7: an approved draft → what Capture saves (saveCaptured): a new transaction, or, when the user confirmed it
 * is a returned card payment, that return (the same accounting as the Add form and the import review), named after
 * the merchant the user wrote, or "Returned payment" when none was named. Null while anything still blocks it.
 */
export function toCaptureItem(d: CaptureDraft, ctx: CaptureContext): CaptureItem | null {
  if (reviewDraft(d, ctx).some((i) => i.blocking)) return null;
  const ret = chosenReturnOf(d, ctx);
  if (ret) return { paymentReturn: { paymentLegId: ret.txId, accountId: d.accountId!, amountCents: d.amountCents!, date: d.date!, merchant: (d.merchantSource === 'words' && d.merchant.trim()) || tr('Returned payment', 'Pago devuelto'), provenance: { source: 'capture', rawDescription: d.sourceText.slice(0, 500) } } };
  const input = toTxInput(d, ctx);
  return input ? { input } : null;
}
