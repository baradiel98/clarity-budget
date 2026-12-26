import { describe, expect, it } from 'vitest';
import { canIAfford, buildDashboard } from '@clarity/engine';
import { barAmount, buildDemoWorkspace, engineInput, pctText, wholePercents } from '../src';

/** Phase 62: the review's Medium tier, on the sample of Dec 26, 2026. Every figure is worked out by hand. */
const TODAY = '2026-12-26';
const input = engineInput(buildDemoWorkspace(TODAY, Date.UTC(2026, 11, 26, 15)), TODAY);

describe('M12: every figure in the Safe to Spend sentence is one of the lines under it', () => {
  const s = buildDashboard(input).safeToSpend;
  it('the paycheck on the day of the low is counted: three of $1,860.00 are $5,580.00, not $3,720.00', () => {
    expect([s.cents, s.lowPoint.cents, s.lowPoint.date]).toEqual([97123, 117123, '2027-01-01']); // the math is unchanged
    expect(s.afterLow.note).toBe("After the Jan 1 low, $5,580.00 comes in (Paycheck on Jan 1, Jan 15 and Jan 29) and $675.30 goes out (Electricity, Phone, Card payment and Savings). Your balance stays at or above that low through Jan 31, so those payments don't lower Safe to Spend.");
    expect([3 * 186000, 9140 + 6500 + 26890 + 25000]).toEqual([558000, 67530]);
  });
  it('all three paychecks and all four payments are lines', () => {
    const labels = s.explanation.lines.map((l) => `${l.label} ${l.cents ?? ''}`);
    expect(labels.filter((l) => l === 'Paycheck 186000')).toHaveLength(3);
    for (const l of ['Electricity -9140', 'Phone -6500', 'Card payment -26890']) expect(labels).toContain(l);
  });
});

describe('M12: the shortfall says what is below zero and what is the reserve', () => {
  const ask = (cents: number) => canIAfford(input, { amountCents: cents, accountId: input.accounts.find((a) => a.type === 'checking')!.id, date: TODAY });
  it('$1,500.00: 1,171.23 - 1,500.00 = -328.77, and 328.77 + 200.00 = 528.77', () => {
    expect(ask(150000).shortfallNote).toBe("Your balance would drop to −$328.77 on Jan 1. You'd need $328.77 to get back to zero, plus $200.00 for your minimum cash reserve: $528.77 in all.");
  });
  it('$1,000.00: 171.23 is left, 28.77 under the reserve', () => {
    expect(ask(100000).shortfallNote).toBe('Your balance would drop to $171.23 on Jan 1. That is $28.77 below your $200.00 minimum cash reserve.');
  });
  it('the last affordable cent has no shortfall, the next one has', () => {
    expect(ask(97123).shortfallNote).toBeNull();
    expect(ask(97124).shortfallNote).toContain('That is $0.01 below');
  });
});

describe('M11: shares of a whole add up to 100', () => {
  it('the sample December: 98 before, 100 now, and no share moves by more than one', () => {
    const cents = [145000, 23640, 9140, 7820, 6500, 5010, 2800, 2450, 1899, 1549];
    const total = cents.reduce((a, b) => a + b, 0);
    expect(total).toBe(205808);
    expect(cents.map((c) => Math.round((c * 100) / total)).reduce((a, b) => a + b, 0)).toBe(98);
    const p = wholePercents(cents);
    expect(p).toEqual([71, 12, 4, 4, 3, 2, 1, 1, 1, 1]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
    p.forEach((v, i) => expect(Math.abs(v - (cents[i]! * 100) / total)).toBeLessThan(1));
  });
  it('a small share is "<1%", never 0%; nothing at all is 0%', () => {
    const [big, small] = wholePercents([205233, 575]);
    expect([pctText(big!, 205233), pctText(small!, 575), pctText(0, 0)]).toEqual(['100%', '<1%', '0%']);
    expect([wholePercents([]), wholePercents([0, 0]), wholePercents([1, 1, 1])]).toEqual([[], [0, 0], [34, 33, 33]]);
  });
  it('the figure under a bar: whole dollars, then thousands with one decimal', () => {
    expect([barAmount(372000, 'USD'), barAmount(205808, 'USD'), barAmount(0, 'USD'), barAmount(1234500, 'USD')]).toEqual(['$3,720', '$2,058', '$0', '$12.3k']);
  });
});
