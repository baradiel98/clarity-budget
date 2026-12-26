import { describe, expect, it } from 'vitest';
import { AMOUNT_INVALID, MAX_AMOUNT_CENTS, amountInputNote, amountProblem, parseAmountDetailed, parseAmountInput, parseBalanceEntry, parseSignedAmountInput, type Cents } from '../src';

/**
 * Phase 9D (audit H3): typed amounts are read without guessing the locale; a separator is accepted only when it has one
 * valid reading. Expected values worked out by hand.
 */
/** The parser before 9D, verbatim (commas removed): used to prove dot-decimal input keeps its exact meaning. */
function before(text: string): Cents | null {
  const cleaned = text.trim().replace(/[\s$€£¥]/g, '').replace(/,/g, '');
  if (cleaned === '') return null;
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!m) return null;
  const wholePart = m[1] ?? '';
  const fracPart = m[2] ?? '';
  if (wholePart === '' && fracPart === '') return null;
  const cents = (wholePart === '' ? 0 : Number(wholePart)) * 100 + Number(fracPart.padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

describe('the cases in the brief', () => {
  it('12.50, 12,50, 1,250.00, 1.250,00 and whole numbers', () => {
    expect(parseAmountInput('12.50')).toBe(1250);
    expect(parseAmountInput('12,50')).toBe(1250); // was 125000 ($1,250.00): the audit defect
    expect(parseAmountInput('12,5')).toBe(1250);
    expect(parseAmountInput('1,250.00')).toBe(125000);
    expect(parseAmountInput('1.250,00')).toBe(125000);
    expect(parseAmountInput('1 250,50')).toBe(125050);
    expect(parseAmountInput('1 250,50')).toBe(125050); // non-breaking space as thousands separator
    expect(parseAmountInput('12')).toBe(1200);
    expect(parseAmountInput('1250')).toBe(125000);
    expect(parseAmountInput('0')).toBe(0);
    expect(parseAmountInput('$1,234,567.89')).toBe(123456789);
    expect(parseAmountInput('€1.234.567,89', 'EUR')).toBe(123456789);
    expect(parseAmountInput('1,250,000')).toBe(125000000);
    expect(parseAmountInput('1.250.000')).toBe(125000000);
  });

  it('ambiguous: one separator followed by exactly three digits is refused with a message (never guessed)', () => {
    for (const t of ['1,250', '1.250', '12.345', '0,500']) {
      const r = parseAmountDetailed(t);
      expect([t, r.ok, !r.ok && r.reason]).toEqual([t, false, 'ambiguous']);
      expect(parseAmountInput(t)).toBeNull();
    }
    expect(parseAmountDetailed('1,250')).toMatchObject({ message: '“1,250” is unclear: the comma could separate thousands or decimals. Type 1250 for $1,250.00, or use at most 2 decimal places (like 12.50 or 12,50).' });
    expect(parseAmountDetailed('1.250')).toMatchObject({ message: '“1.250” is unclear: the point could separate thousands or decimals. Type 1250 for $1,250.00, or use at most 2 decimal places (like 12.50 or 12,50).' });
    // with no minor units (yen) a separator can only be thousands: one reading, accepted
    expect(parseAmountInput('1,250', 'JPY')).toBe(1250);
    expect(parseAmountInput('1.250', 'JPY')).toBe(1250);
    expect(parseAmountInput('12.5', 'JPY')).toBeNull();
  });

  it('empty, multiple separators and malformed values are refused', () => {
    expect(parseAmountDetailed('')).toMatchObject({ ok: false, reason: 'empty' });
    expect(parseAmountDetailed('   ')).toMatchObject({ ok: false, reason: 'empty' });
    for (const t of ['1,25,000', '12 50', '1,2.5', '1.2.3', '12..5', '.', ',', 'abc', '12a', '1e3', '-', '5-', '12,50,', '1 250.000,00', '1,234,5']) {
      expect([t, parseAmountDetailed(t)]).toEqual([t, { ok: false, reason: 'invalid', message: AMOUNT_INVALID }]);
    }
  });

  it('negative values where they are allowed (balances): the sign is never dropped', () => {
    expect(parseSignedAmountInput('-12,50')).toBe(-1250);
    expect(parseSignedAmountInput('−1.250,00')).toBe(-125000);
    expect(parseSignedAmountInput('-$1,250.10')).toBe(-125010);
    expect(parseSignedAmountInput('- 50')).toBe(-5000);
    expect(parseSignedAmountInput('-1,250')).toBeNull(); // ambiguous
    expect(parseSignedAmountInput('5-0')).toBeNull();
    expect(parseBalanceEntry('-12,50', 'USD')).toEqual({ ok: true, cents: -1250 });
    expect(parseBalanceEntry('1,250', 'USD')).toMatchObject({ ok: false, message: expect.stringContaining('is unclear') });
    expect(parseBalanceEntry('320,00', 'USD', 'owed')).toEqual({ ok: true, cents: 32000 });
  });

  it('very large values and precision limits: integer cents only, never a rounded float', () => {
    // Phase 62 (review M6): the most that can be entered is $999,999,999.99, and more is refused with that reason
    expect(parseAmountInput('999999999.99')).toBe(MAX_AMOUNT_CENTS);
    expect(parseAmountInput('999.999.999,99')).toBe(99_999_999_999);
    for (const t of ['1000000000', '90071992547409.91', '99999999999999999']) expect([t, parseAmountDetailed(t)]).toEqual([t, { ok: false, reason: 'max', message: 'The most you can enter is $999,999,999.99.' }]);
    expect(parseAmountInput('0.1')).toBe(10);
    expect(parseAmountInput('0,01')).toBe(1);
    expect(parseAmountInput('12.345,67')).toBe(1234567);
  });
});

/** Phase 62 (review M5 and M6): a refused amount says why, and a sign is never changed. */
describe('why an amount is refused', () => {
  const NEG = "An amount can't be negative. Enter it without the minus sign.";
  it('a negative amount is refused as negative, however it is written; before, -100 was read as $100', () => {
    for (const t of ['-100', '−100', '-5', '- 5', '-$12.50', '-12,50']) expect([t, parseAmountDetailed(t)]).toEqual([t, { ok: false, reason: 'negative', message: NEG }]);
    expect(amountProblem('-5')).toBe(NEG);
  });
  it('more than 2 decimal places, the maximum and zero each have their own words', () => {
    for (const t of ['999999999.999', '10.0055', '1.250,000', '1,250.000']) expect([t, amountProblem(t)]).toEqual([t, 'Use at most 2 decimal places, like 12.50.']);
    expect(amountProblem('10.005')).toBe('“10.005” is unclear: the point could separate thousands or decimals. Type 10005 for $10,005.00, or use at most 2 decimal places (like 12.50 or 12,50).');
    expect(amountProblem('1000000000')).toBe('The most you can enter is $999,999,999.99.');
    for (const t of ['0', '0.00', '']) expect([t, amountProblem(t)]).toEqual([t, 'Enter an amount greater than zero.']);
    expect([amountProblem('0.01'), amountProblem('12,50'), amountProblem('999999999.99')]).toEqual([null, null, null]);
  });
});

describe('what the field shows', () => {
  it('“Read as …” only when a separator had to be read; the reason when it can’t be read; nothing for plain input', () => {
    expect(amountInputNote('12,50')).toEqual({ tone: 'info', text: 'Read as $12.50' });
    expect(amountInputNote('1.250,00')).toEqual({ tone: 'info', text: 'Read as $1,250.00' });
    expect(amountInputNote('1,250.00')).toEqual({ tone: 'info', text: 'Read as $1,250.00' });
    expect(amountInputNote('€12,50', 'EUR')).toEqual({ tone: 'info', text: 'Read as €12.50' });
    expect(amountInputNote('12.50')).toBeNull();
    expect(amountInputNote('12')).toBeNull();
    expect(amountInputNote('')).toBeNull();
    expect(amountInputNote('1,250')).toMatchObject({ tone: 'error', text: expect.stringContaining('is unclear') });
    expect(amountInputNote('12 50')).toEqual({ tone: 'error', text: AMOUNT_INVALID });
    expect(amountInputNote('-12,50', 'USD', true)).toEqual({ tone: 'info', text: 'Read as −$12.50' });
  });
});

describe('existing dot-decimal input keeps its exact meaning', () => {
  it('every plain or dot-decimal amount (with or without $) reads exactly as before', () => {
    let n = 0;
    for (let w = 0; w < 3000; w += w < 50 ? 1 : 37) for (const f of ['', '.', '.5', '.05', '.50', '.99']) for (const sym of ['', '$']) {
      const t = `${sym}${w}${f}`;
      expect([t, parseAmountInput(t)]).toEqual([t, before(t)]);
      n++;
    }
    for (const t of ['.5', '.05', '1234567.89', '0.07', '19.99']) expect([t, parseAmountInput(t)]).toEqual([t, before(t)]);
    expect(n).toBeGreaterThan(1000);
  });

  it('US-style thousands groups with decimals or several groups read as before', () => {
    for (const t of ['1,234.56', '12,345.6', '123,456.78', '1,234,567', '1,234,567.89', '$9,999.99', '10,000,000.00', '1,000.']) expect([t, parseAmountInput(t)]).toEqual([t, before(t)]);
  });

  it('the only inputs whose meaning changed (all were misread or ambiguous before)', () => {
    // read differently now (the old reading was wrong for a comma-decimal user)
    expect([before('12,50'), parseAmountInput('12,50')]).toEqual([125000, 1250]);
    expect([before('12 50'), parseAmountInput('12 50')]).toEqual([125000, null]);
    // one comma, three digits: previously thousands, now refused as ambiguous with a message
    expect([before('1,250'), parseAmountInput('1,250')]).toEqual([125000, null]);
    // newly accepted: comma decimals and dot thousands groups
    expect([before('1.250,00'), parseAmountInput('1.250,00')]).toEqual([null, 125000]);
  });
});
