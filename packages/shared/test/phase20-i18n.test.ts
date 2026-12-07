import { afterEach, describe, expect, it } from 'vitest';
import {
  AMOUNT_INVALID,
  amountInputNote,
  CATCHUP_COUNT,
  formatMonthYear,
  formatShortDate,
  formatWeekdayDate,
  getLocale,
  IMPORT_BUTTON,
  LANGUAGE_UI,
  LEDGER_DAY_HINT,
  monthNameLong,
  monthNameShort,
  parseAmountDetailed,
  relativeDay,
  resolveLanguage,
  setLocale,
  TERMS,
  tr,
  transferStatusOptions,
  WHATIF_BADGE,
} from '../src';
import * as shared from '../src';
import { TERMS_ES } from '../src/terms.es';

/** [path, English, Spanish] for every plain text (functions are covered by the examples above). */
function pairs(en: unknown, es: unknown, path: string, out: [string, string, string][]) {
  if (typeof en === 'string' && typeof es === 'string') out.push([path, en, es]);
  else if (en && es && typeof en === 'object' && typeof es === 'object')
    for (const k of Object.keys(en)) pairs((en as Record<string, unknown>)[k], (es as Record<string, unknown>)[k], `${path}.${k}`, out);
  return out;
}

afterEach(() => setLocale('en'));

describe('Phase 20: language', () => {
  it('English is the default and is unchanged', () => {
    expect(getLocale()).toBe('en');
    expect(TERMS.safeToSpend).toBe('Safe to Spend');
    expect(TERMS.tabs.home).toBe('Home');
    expect(formatShortDate('2025-09-15')).toBe('Sep 15');
    expect(formatWeekdayDate('2025-09-15')).toBe('Mon, Sep 15');
    expect(formatMonthYear('2025-09-15')).toBe('September 2025');
    expect(relativeDay('2025-09-20', '2025-09-15')).toBe('In 5 days');
  });

  it('imported constants follow the language (live bindings) and switch back', () => {
    setLocale('es');
    expect(TERMS.safeToSpend).toBe('Disponible para gastar');
    expect(TERMS.tabs).toEqual({ home: 'Inicio', transactions: 'Movimientos', planning: 'Planificación', settings: 'Ajustes', more: 'Más' });
    expect(WHATIF_BADGE).toBe('Simulación');
    expect(CATCHUP_COUNT(1)).toBe('1 vencido');
    expect(CATCHUP_COUNT(3)).toBe('3 vencidos');
    expect(LEDGER_DAY_HINT('Tap').startsWith('Toca una fecha')).toBe(true);
    expect(IMPORT_BUTTON(1, 0)).toBe('Importar 1 movimiento');
    expect(IMPORT_BUTTON(2, 1, 1)).toBe('Importar 2 movimientos, vincular 1 con existentes y registrar 1 pago devuelto');
    expect(transferStatusOptions(true).find((o) => o.value === 'sent')?.label).toBe('Enviada · esperando que el emisor de la tarjeta la procese');
    setLocale('en');
    expect(TERMS.safeToSpend).toBe('Safe to Spend');
    expect(IMPORT_BUTTON(2, 1, 1)).toBe('Import 2 transactions, link 1 to existing and record 1 returned payment');
  });

  it('dates are written the Spanish way', () => {
    setLocale('es');
    expect(formatShortDate('2025-09-15')).toBe('15 sept');
    expect(formatWeekdayDate('2025-09-15')).toBe('lun, 15 sept');
    expect(formatMonthYear('2025-09-15')).toBe('septiembre de 2025');
    expect(monthNameLong(1)).toBe('enero');
    expect(monthNameShort(12)).toBe('dic');
    expect(relativeDay('2025-09-15', '2025-09-15')).toBe('Hoy');
    expect(relativeDay('2025-09-16', '2025-09-15')).toBe('Mañana');
    expect(relativeDay('2025-09-14', '2025-09-15')).toBe('Ayer');
    expect(relativeDay('2025-09-20', '2025-09-15')).toBe('En 5 días');
    expect(relativeDay('2025-09-12', '2025-09-15')).toBe('Hace 3 días');
  });

  it('amount parsing is the same in both languages; only the message changes', () => {
    const en = parseAmountDetailed('12,50');
    setLocale('es');
    expect(parseAmountDetailed('12,50')).toEqual(en);
    expect(parseAmountDetailed('abc')).toEqual({ ok: false, reason: 'invalid', message: 'Ingresa un monto como 12.50 o 12,50.' });
    expect(AMOUNT_INVALID).toBe('Ingresa un monto como 12.50 o 12,50.');
    expect(amountInputNote('12,50')).toEqual({ tone: 'info', text: 'Se lee como $12.50' });
  });

  it('every Spanish text differs from its English, except names kept on purpose', () => {
    // Guards against an entry accidentally left in English. Brand names and symbols are the only exceptions.
    const kept = new Set(['Clarity', 'Clarity Capture']);
    const all: [string, string, string][] = [];
    for (const k of Object.keys(TERMS_ES)) pairs((shared as Record<string, unknown>)[k], (TERMS_ES as Record<string, unknown>)[k], k, all);
    expect(all.length).toBeGreaterThan(150);
    for (const [key, en, es] of all) {
      if (kept.has(en) || key.endsWith('.value')) continue; // .value: ids, not text
      expect(es === en ? key : null).toBeNull();
    }
  });

  it('resolveLanguage follows the device for System', () => {
    expect(resolveLanguage('system', 'es-MX')).toBe('es');
    expect(resolveLanguage('system', 'es-419')).toBe('es');
    expect(resolveLanguage('system', 'ES')).toBe('es');
    expect(resolveLanguage('system', 'en-US')).toBe('en');
    expect(resolveLanguage('system', 'pt-BR')).toBe('en');
    expect(resolveLanguage('system', undefined)).toBe('en');
    expect(resolveLanguage('en', 'es-MX')).toBe('en');
    expect(resolveLanguage('es', 'en-US')).toBe('es');
  });

  it('tr and the language setting labels', () => {
    expect(tr('Home', 'Inicio')).toBe('Home');
    expect(LANGUAGE_UI.options().map((o) => o.label)).toEqual(['System', 'English', 'Español']);
    setLocale('es');
    expect(tr('Home', 'Inicio')).toBe('Inicio');
    expect(LANGUAGE_UI.label()).toBe('Idioma');
    expect(LANGUAGE_UI.options().map((o) => o.label)).toEqual(['Sistema', 'English', 'Español']);
  });
});
