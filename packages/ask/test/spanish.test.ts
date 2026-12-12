import { afterAll, describe, expect, it } from 'vitest';
import { setLocale } from '@clarity/shared';
import { buildDemoWorkspace, localizeWorkspace } from '@clarity/data';
import { ask, ASK_UI, forRules, localAskInterpreter, looksSpanish, spanishToEnglish, SUPPORTED_EXAMPLES, validateResponse } from '../src';
import { ctxOf } from './fixture';

/**
 * Phase 20b: Spanish questions are read through a fixed phrase table (spanish.ts). Each Spanish suggestion and example
 * must select the same question type as its English counterpart, and get a validated answer from the Spanish sample data.
 */
const today = '2026-11-17';
const intentOf = (q: string) => (localAskInterpreter.interpret(q, today) as { intent: string; rule: string }).rule;
afterAll(() => setLocale('en'));

describe('Spanish questions', () => {
  it('reads as Spanish only when it is', () => {
    expect(looksSpanish('¿Cuánto gasté?')).toBe(true);
    expect(looksSpanish('Gastos por categoría el mes pasado')).toBe(true);
    expect(looksSpanish('How much did I spend last month?')).toBe(false);
    expect(looksSpanish('What is my Safe to Spend?')).toBe(false);
    // an English question goes to the rules unchanged
    expect(forRules('When is Rent due?')).toBe('When is Rent due?');
  });

  it('rewrites question phrases, periods, months and weekdays; names stay as written', () => {
    expect(spanishToEnglish('¿Cuánto gasté en Supermercado el mes pasado?')).toBe('how much did i spend at Supermercado last month?');
    expect(spanishToEnglish('¿Cuánto tendré el 15 de diciembre?')).toBe('how much will i have on december 15?');
    expect(spanishToEnglish('¿Cuándo vence la Renta?')).toBe('when is Renta due?');
    expect(spanishToEnglish('¿Cuánto hay en mi Cuenta de cheques?')).toBe('how much is in my Cuenta de cheques?');
    expect(spanishToEnglish('¿Puedo gastar $300 el viernes desde Cuenta de cheques?')).toBe('can i spend $300 on friday from Cuenta de cheques?');
    expect(spanishToEnglish('¿Gasté más en octubre que en septiembre?')).toBe('spent more in october than in september?');
    expect(spanishToEnglish('movimientos de los últimos 30 días')).toBe('transactions last 30 days');
    expect(spanishToEnglish('¿Qué pasa el 3 de dic?')).toBe('what happens on dec 3?');
  });

  it('every Spanish suggestion and example selects the same rule as its English counterpart', () => {
    setLocale('en');
    const en = [...ASK_UI.suggestions, ...SUPPORTED_EXAMPLES];
    setLocale('es');
    const es = [...ASK_UI.suggestions, ...SUPPORTED_EXAMPLES];
    expect(es.length).toBe(en.length);
    expect(es).not.toEqual(en);
    for (let i = 0; i < en.length; i++) expect([es[i], intentOf(es[i]!)]).toEqual([es[i], intentOf(en[i]!)]);
  });

  it('each one, asked of the Spanish sample data, gets a validated answer or a specific clarification in Spanish', () => {
    setLocale('es');
    const demo = localizeWorkspace(buildDemoWorkspace(today, Date.UTC(2026, 10, 17)));
    const ctx = ctxOf(demo, { today });
    for (const q of [...ASK_UI.suggestions, ...SUPPORTED_EXAMPLES]) {
      const r = ask(q, ctx);
      expect([q, validateResponse(r, demo).issues]).toEqual([q, []]);
      expect([q, r.type]).not.toEqual([q, 'unsupported']);
    }
  });

  it('a Spanish record goes to Capture exactly as written', () => {
    const r = localAskInterpreter.interpret('Gasté $45 en Farmacia ayer', today) as { intent: string; text: string };
    expect(r).toMatchObject({ intent: 'capture', text: 'Gasté $45 en Farmacia ayer' });
  });

  it('the spending breakdown names its grouping in Spanish', () => {
    setLocale('es');
    const demo = localizeWorkspace(buildDemoWorkspace(today, Date.UTC(2026, 10, 17)));
    const r = ask('Gastos por categoría el mes pasado', ctxOf(demo, { today }));
    expect(r.type).toBe('answer');
    expect(JSON.stringify(r)).toContain(', por categoría');
    expect(JSON.stringify(r)).toContain('octubre de 2026');
  });
});
