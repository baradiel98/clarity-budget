import { afterAll, describe, expect, it } from 'vitest';
import { setLocale } from '@clarity/shared';
import { buildDemoWorkspace, localizeWorkspace } from '@clarity/data';
import { entryPhraseToSpanish, interpretLocal, looksSpanishEntry, spanishEntryToEnglish, type CaptureContext, type CaptureDraft } from '../src';

/**
 * Phase 20b: Spanish entries. Each Spanish example must give the same drafts as its English counterpart (kind, amount,
 * date, merchant, category, account, splits), while showing the person's own Spanish sentence.
 */
const TODAY = '2026-11-17';
const PAIRS: [string, string][] = [
  ['Yesterday I spent $45 at Walmart on groceries, $18 at Starbucks for coffee, and today I paid $65 for gas at Shell.', 'Ayer gasté $45 en Walmart en supermercado, $18 en Starbucks en café, y hoy pagué $65 de gasolina en Shell.'],
  ['Received my paycheck of $1,850 today.', 'Hoy recibí mi sueldo de $1,850.'],
  ['Paid $300 toward my credit card today.', 'Hoy pagué $300 a mi tarjeta de crédito.'],
  ['I spent $120 at Costco today: $70 groceries, $30 household supplies, and $20 personal care.', 'Hoy gasté $120 en Costco: $70 de supermercado, $30 de artículos para el hogar y $20 de cuidado personal.'],
];
const ctxIn = (lang: 'en' | 'es'): CaptureContext => {
  setLocale(lang);
  const data = localizeWorkspace(buildDemoWorkspace(TODAY, Date.UTC(2026, 10, 17)));
  return { today: TODAY, currency: 'USD', categories: data.categories, accounts: data.accounts, defaultAccountId: data.settings.defaultAccountId, transactions: data.transactions };
};
const shape = (d: CaptureDraft) => ({ kind: d.kind, amount: d.amountCents, date: d.date, categoryId: d.categoryId, accountId: d.accountId, toAccountId: d.toAccountId, merchantSource: d.merchantSource, splits: d.splits.map((s) => [s.amountCents, s.categoryId]) });
afterAll(() => setLocale('en'));

describe('Spanish entries in Capture', () => {
  it('reads as Spanish only when it is', () => {
    expect(looksSpanishEntry('Ayer gasté $45 en Walmart')).toBe(true);
    expect(looksSpanishEntry('Yesterday I spent $45 at Walmart on groceries')).toBe(false);
    expect(looksSpanishEntry('Paid $300 toward my credit card today.')).toBe(false);
  });

  it('rewrites grammar words only; names and content words stay as written', () => {
    expect(spanishEntryToEnglish('Ayer gasté $45 en Walmart en supermercado')).toBe('yesterday spent $45 at Walmart on supermercado');
    expect(spanishEntryToEnglish('Hoy recibí mi sueldo de $1,850.')).toBe('today received my paycheck of $1,850.');
    expect(spanishEntryToEnglish('Pagué $300 a mi tarjeta de crédito el 3 de diciembre')).toBe('paid $300 toward my credit card december 3');
    expect(entryPhraseToSpanish('yesterday')).toBe('ayer');
    expect(entryPhraseToSpanish('december 3')).toBe('3 de diciembre');
  });

  it('each Spanish example gives the same drafts as its English counterpart', () => {
    const en = ctxIn('en');
    const english = PAIRS.map(([t]) => interpretLocal(t, en).drafts.map(shape));
    const es = ctxIn('es');
    for (let i = 0; i < PAIRS.length; i++) {
      const r = interpretLocal(PAIRS[i]![1], es);
      expect([PAIRS[i]![1], r.drafts.map(shape)]).toEqual([PAIRS[i]![1], english[i]]);
      expect(r.notUnderstood).toEqual([]);
    }
  });

  it('shows the person’s own Spanish words: each draft’s sentence, split labels, merchant names', () => {
    const r = interpretLocal(PAIRS[0]![1], ctxIn('es'));
    expect(r.drafts.map((d) => d.sourceText)).toEqual(['Ayer gasté $45 en Walmart en supermercado', '$18 en Starbucks en café', 'hoy pagué $65 de gasolina en Shell.']);
    expect(r.drafts.map((d) => d.merchant)).toEqual(['Walmart', 'Starbucks', 'Shell']);
    const split = interpretLocal(PAIRS[3]![1], ctxIn('es')).drafts[0]!;
    expect(split.splits.map((s) => s.label)).toEqual(['supermercado', 'artículos para el hogar', 'cuidado personal']);
    expect(split.sourceText).toBe(PAIRS[3]![1]);
    const paid = interpretLocal(PAIRS[1]![1], ctxIn('es')).drafts[0]!;
    expect(paid.merchant).toBe('Sueldo');
  });

  it('a Spanish sentence with no amount is reported as written', () => {
    expect(interpretLocal('Ayer fui al cine con mi familia.', ctxIn('es')).notUnderstood).toEqual(['Ayer fui al cine con mi familia.']);
  });
});
