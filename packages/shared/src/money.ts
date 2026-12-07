import type { Cents, CurrencyCode } from './types';
import { onLocale, tr } from './i18n';

/**
 * Integer-cent money helpers. No floating point is used for any money value.
 * All functions throw on non-integer input so a float can never leak into totals.
 */

export function assertCents(value: number, label = 'amount'): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer number of cents`);
  }
  return value;
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) total += assertCents(v);
  return assertCents(total, 'sum');
}

export const absCents = (c: Cents): Cents => (c < 0 ? -c : c);

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  CAD: '$',
  AUD: '$',
  MXN: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

/** Currencies without minor units. Phase 1 still stores "cents" = whole units for these. */
const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

export function currencyDecimals(currency: CurrencyCode): number {
  return ZERO_DECIMAL.has(currency) ? 0 : 2;
}

export interface FormatOptions {
  /** 'auto': minus only when negative. 'always': + or −. 'never': magnitude only. */
  sign?: 'auto' | 'always' | 'never';
  /** Hide the minor units when they are zero (e.g. $1,200). */
  compact?: boolean;
}

/**
 * Deterministic formatter (does not depend on Intl, so identical on every platform).
 * Uses a true minus sign (U+2212) for negatives.
 */
export function formatCents(cents: Cents, currency: CurrencyCode = 'USD', opts: FormatOptions = {}): string {
  assertCents(cents);
  const sign = opts.sign ?? 'auto';
  const decimals = currencyDecimals(currency);
  const neg = cents < 0;
  const abs = absCents(cents);
  const base = 10 ** decimals;
  const whole = Math.floor(abs / base);
  const frac = abs % base;
  const wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let body = wholeStr;
  if (decimals > 0 && !(opts.compact && frac === 0)) {
    body += '.' + String(frac).padStart(decimals, '0');
  }
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const value = symbol + body;
  if (sign === 'never') return value;
  if (neg) return '−' + value;
  if (sign === 'always' && cents > 0) return '+' + value;
  return value;
}

/**
 * Phase 9D (audit H3): what a typed amount means, without guessing the user's locale. Clarity doesn't know the
 * device's number format (and formats amounts the same way everywhere), so a separator is accepted only when it has
 * exactly one valid reading; anything else is refused with a reason, never silently turned into another value:
 *   - one decimal mark: "." or "," followed by at most the currency's decimals ("12.50", "12,50", "12,5", ".5", "12.");
 *   - thousands separators: "," "." or a space, in groups of exactly three ("1,250,000", "1.250.000", "1 250");
 *   - both marks: the last one is the decimal mark and appears once ("1,250.00", "1.250,00", "1 250,50");
 *   - "1,250" / "1.250" (one separator, exactly three digits after) is AMBIGUOUS (1,250.00 or 1.25): refused with a
 *     message, unless the currency has no minor units (then it can only be thousands);
 *   - currency symbols and spaces around the number are ignored; nothing else is accepted.
 * Before 9D, commas were removed: "12,50" was read as 1,250.00 (a 100× error), "12 50" as 1,250.00.
 * `interpreted` is true when a comma decimal or a thousands separator was read (the UI then shows "Read as …").
 */
export type AmountParse =
  | { ok: true; cents: Cents; interpreted: boolean }
  | { ok: false; reason: 'empty' | 'invalid' | 'ambiguous'; message: string };

export let AMOUNT_INVALID = 'Enter an amount like 12.50 or 12,50.';
const AMOUNT_INVALID_EN = AMOUNT_INVALID;
const AMOUNT_AMBIGUOUS_EN = (typed: string, mark: ',' | '.', digits: string, asThousands: string) =>
  `“${typed}” is unclear: the ${mark === ',' ? 'comma' : 'point'} could separate thousands or decimals. Type ${digits} for ${asThousands}, or use two decimals (like 12.50 or 12,50).`;
const AMOUNT_AMBIGUOUS_ES: typeof AMOUNT_AMBIGUOUS_EN = (typed, mark, digits, asThousands) =>
  `“${typed}” no es claro: ${mark === ',' ? 'la coma' : 'el punto'} podría separar miles o decimales. Escribe ${digits} para ${asThousands}, o usa dos decimales (como 12.50 o 12,50).`;
export let AMOUNT_AMBIGUOUS = AMOUNT_AMBIGUOUS_EN;
/** Phase 20: the amount messages follow the language (live bindings, like terms.ts). Parsing itself never changes. */
onLocale((l) => {
  AMOUNT_INVALID = l === 'es' ? 'Ingresa un monto como 12.50 o 12,50.' : AMOUNT_INVALID_EN;
  AMOUNT_AMBIGUOUS = l === 'es' ? AMOUNT_AMBIGUOUS_ES : AMOUNT_AMBIGUOUS_EN;
});

export function parseAmountDetailed(text: string, currency: CurrencyCode = 'USD'): AmountParse {
  const decimals = currencyDecimals(currency);
  const typed = text.trim();
  const s = typed.replace(/[$€£¥]/g, '').replace(/[\u00A0\u2007\u202F\u2009]/g, ' ').trim().replace(/ +/g, ' ');
  if (s === '') return { ok: false, reason: 'empty', message: AMOUNT_INVALID };
  const bad = { ok: false as const, reason: 'invalid' as const, message: AMOUNT_INVALID };
  if (/[^\d., ]/.test(s)) return bad;
  const seps = s.replace(/\d/g, '');
  let intPart = s;
  let frac = '';
  let group: string | null = null;
  let decimalMark: ',' | '.' | null = null;
  if (seps !== '') {
    const last = seps[seps.length - 1]!;
    const lastAt = s.lastIndexOf(last);
    const after = s.slice(lastAt + 1);
    const others = new Set([...seps].filter((c) => c !== last));
    if (last === ' ' || seps.split(last).length - 1 > 1) {
      // only thousands separators (the last separator repeats, or is a space): one kind, groups of three
      if (others.size > 0) return bad;
      group = last;
    } else if (others.size > 0) {
      // two kinds: the last (appearing once) is the decimal mark; the other separates thousands
      if (others.size > 1) return bad;
      decimalMark = last as ',' | '.';
      group = [...others][0]!;
      intPart = s.slice(0, lastAt);
      frac = after;
    } else if (after.length === 3 && /^\d{1,3}$/.test(s.slice(0, lastAt))) {
      // "1,250" / "1.250": thousands, or a decimal with three places: only one is possible without minor units
      if (decimals > 0) return { ok: false, reason: 'ambiguous', message: AMOUNT_AMBIGUOUS(typed, last as ',' | '.', s.replace(/\D/g, ''), formatCents(Number(s.replace(/\D/g, '')) * 10 ** decimals, currency)) };
      group = last;
    } else {
      decimalMark = last as ',' | '.';
      intPart = s.slice(0, lastAt);
      frac = after;
    }
  }
  if (decimalMark !== null && (decimals === 0 ? frac.length > 0 : frac.length > decimals)) return bad;
  if (!/^\d*$/.test(frac)) return bad;
  let digits = intPart;
  if (group !== null) {
    const parts = intPart.split(group);
    if (!/^\d{1,3}$/.test(parts[0]!) || parts.slice(1).some((g) => !/^\d{3}$/.test(g))) return bad;
    digits = parts.join('');
  }
  if (!/^\d*$/.test(digits)) return bad;
  if (digits === '' && frac === '') return bad;
  const whole = digits === '' ? 0 : Number(digits);
  const cents = whole * 10 ** decimals + (decimals === 0 ? 0 : Number(frac.padEnd(decimals, '0') || '0'));
  if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(whole)) return bad;
  return { ok: true, cents, interpreted: group !== null || decimalMark === ',' };
}

/**
 * Parse what a person types into an amount field: "12", "12.5", "12,50", "1,234.56", "1.234,56", "$7.00".
 * Returns a positive magnitude in cents, or null when the text is not a valid, unambiguous amount
 * (`parseAmountDetailed` says why). Never uses parseFloat.
 */
export function parseAmountInput(text: string, currency: CurrencyCode = 'USD'): Cents | null {
  const r = parseAmountDetailed(text, currency);
  return r.ok ? r.cents : null;
}

/** Phase 9D: the signed version of parseAmountDetailed (a leading "-" or "−", never dropped). */
export function parseSignedAmountDetailed(text: string, currency: CurrencyCode = 'USD'): AmountParse {
  const t = text.trim().replace(/[$€£¥]/g, '').replace(/\u2212/g, '-').trim(); // spaces are read by parseAmountDetailed
  const neg = t.startsWith('-');
  const rest = neg ? t.slice(1) : t;
  if (rest.includes('-')) return { ok: false, reason: 'invalid', message: AMOUNT_INVALID };
  const r = parseAmountDetailed(rest, currency);
  return r.ok && neg ? { ...r, cents: -r.cents } : r;
}

/**
 * Phase 4A.5.8: parse a signed balance ("-50", "−50.00", "-$50", "$-50", "1,250.00"). A leading minus sign
 * (hyphen or the "−" character) makes it negative; the sign is never dropped. Returns null when invalid.
 */
export function parseSignedAmountInput(text: string, currency: CurrencyCode = 'USD'): Cents | null {
  const r = parseSignedAmountDetailed(text, currency);
  return r.ok ? r.cents : null;
}

/**
 * Phase 9D: the note an amount field shows under what was typed: the reason when it can't be read (ambiguous or
 * malformed), "Read as $12.50" when a comma decimal or thousands separator was read, otherwise nothing (plain "12.50"
 * or "12" needs no confirmation). Empty text: nothing.
 */
export function amountInputNote(text: string, currency: CurrencyCode = 'USD', signed = false): { tone: 'error' | 'info'; text: string } | null {
  if (text.trim() === '') return null;
  const r = signed ? parseSignedAmountDetailed(text, currency) : parseAmountDetailed(text, currency);
  if (!r.ok) return { tone: 'error', text: r.message };
  return r.interpreted ? { tone: 'info', text: tr(`Read as ${formatCents(r.cents, currency)}`, `Se lee como ${formatCents(r.cents, currency)}`) } : null;
}

/** Cents → plain decimal string for inputs / CSV ("-12.30"). */
export function centsToDecimalString(cents: Cents, currency: CurrencyCode = 'USD'): string {
  assertCents(cents);
  const decimals = currencyDecimals(currency);
  const neg = cents < 0;
  const abs = absCents(cents);
  if (decimals === 0) return (neg ? '-' : '') + String(abs);
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return (neg ? '-' : '') + s;
}

/** Integer percentage change, rounded half away from zero; null when base is 0. */
export function percentChange(from: Cents, to: Cents): number | null {
  if (from === 0) return null;
  const num = (to - from) * 100;
  const q = num / Math.abs(from);
  return q < 0 ? -Math.round(-q) : Math.round(q);
}
