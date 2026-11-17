import { describe, expect, it } from 'vitest';
import { parsePeriod } from '../src';

/** Phase 7A: dates and periods in questions (independent of Capture's past-leaning date reader). */
const T = '2026-11-17'; // a Tuesday
const one = (text: string, lean: 'past' | 'future' | 'any' = 'any', today = T) => {
  const r = parsePeriod(text, today, lean);
  expect(r.matches).toHaveLength(1);
  const { from, to } = r.matches[0]!.period;
  return [from, to];
};

describe('periods', () => {
  it('today, yesterday, tomorrow', () => {
    expect(one('today')).toEqual([T, T]);
    expect(one('yesterday')).toEqual(['2026-11-16', '2026-11-16']);
    expect(one('tomorrow')).toEqual(['2026-11-18', '2026-11-18']);
  });
  it('weeks run Monday to Sunday', () => {
    expect(one('this week')).toEqual(['2026-11-16', '2026-11-22']);
    expect(one('last week')).toEqual(['2026-11-09', '2026-11-15']);
    expect(one('next week')).toEqual(['2026-11-23', '2026-11-29']);
    expect(one('this week', 'any', '2026-11-22')).toEqual(['2026-11-16', '2026-11-22']); // Sunday is the last day
    expect(one('this week', 'any', '2026-11-23')).toEqual(['2026-11-23', '2026-11-29']); // Monday starts a new one
  });
  it('months, across year and leap-year boundaries', () => {
    expect(one('this month')).toEqual(['2026-11-01', '2026-11-30']);
    expect(one('last month')).toEqual(['2026-10-01', '2026-10-31']);
    expect(one('last month', 'any', '2027-01-05')).toEqual(['2026-12-01', '2026-12-31']);
    expect(one('last month', 'any', '2028-03-31')).toEqual(['2028-02-01', '2028-02-29']);
    expect(one('next month', 'any', '2026-12-31')).toEqual(['2027-01-01', '2027-01-31']);
    expect(one('last 3 months')).toEqual(['2026-08-01', '2026-10-31']);
  });
  it('named months lean the way the question does', () => {
    expect(one('in October', 'past')).toEqual(['2026-10-01', '2026-10-31']);
    expect(one('in December', 'past')).toEqual(['2025-12-01', '2025-12-31']); // spending in December: the last one
    expect(one('in December', 'future')).toEqual(['2026-12-01', '2026-12-31']);
    expect(one('in March', 'future')).toEqual(['2027-03-01', '2027-03-31']); // bills in March: the next one
    expect(one('in November', 'past')).toEqual(['2026-11-01', '2026-11-30']); // the current month either way
    expect(one('October 2025', 'future')).toEqual(['2025-10-01', '2025-10-31']); // a written year wins
  });
  it('last / next N days include today', () => {
    expect(one('last 30 days')).toEqual(['2026-10-19', T]);
    expect(one('past 7 days')).toEqual(['2026-11-11', T]);
    expect(one('next 14 days')).toEqual([T, '2026-11-30']);
    expect(one('next two weeks')).toEqual([T, '2026-11-30']);
  });
  it('explicit ranges, inclusive; "before" stops the day before', () => {
    expect(one('between Oct 1 and Oct 15')).toEqual(['2026-10-01', '2026-10-15']);
    expect(one('from September to October')).toEqual(['2026-09-01', '2026-10-31']);
    expect(one('from 2026-10-30 to 2026-11-02')).toEqual(['2026-10-30', '2026-11-02']);
    expect(one('since September')).toEqual(['2026-09-01', T]);
    expect(one('until Dec 31')).toEqual([T, '2026-12-31']);
    expect(one('before Dec 31')).toEqual([T, '2026-12-30']);
    expect(one('through the end of the month')).toEqual([T, '2026-11-30']);
  });
  it('future dates are never pushed into the past (unlike a record’s date in Capture)', () => {
    expect(one('Dec 3', 'future')).toEqual(['2026-12-03', '2026-12-03']);
    expect(one('Dec 3', 'any')).toEqual(['2026-12-03', '2026-12-03']);
    expect(one('Dec 3', 'past')).toEqual(['2025-12-03', '2025-12-03']);
    expect(one('Nov 1', 'future')).toEqual(['2027-11-01', '2027-11-01']);
    expect(one('next friday')).toEqual(['2026-11-20', '2026-11-20']);
    expect(one('last friday')).toEqual(['2026-11-13', '2026-11-13']);
    expect(one('the 20th', 'future')).toEqual(['2026-11-20', '2026-11-20']);
    expect(one('the 20th', 'past')).toEqual(['2026-10-20', '2026-10-20']);
    expect(one('in 2 weeks')).toEqual(['2026-12-01', '2026-12-01']);
    expect(one('3 days ago')).toEqual(['2026-11-14', '2026-11-14']);
  });
  it('a numeric date that could be read two ways is reported with both readings', () => {
    const r = parsePeriod('on 3/4', T);
    expect(r.matches[0]!.alternatives!.map((p) => p.from)).toEqual(['2026-03-04', '2026-04-03']);
    expect(parsePeriod('on 3/15', T).matches[0]!.alternatives).toBeUndefined(); // 15 can't be a month
    expect(parsePeriod('on 4/4', T).matches[0]!.alternatives).toBeUndefined();
  });
  it('impossible dates and vague words are unresolved, never guessed', () => {
    expect(parsePeriod('Feb 30', T)).toMatchObject({ matches: [], unresolved: [{ text: 'Feb 30' }] });
    expect(parsePeriod('Feb 29', T, 'past').matches).toHaveLength(0); // 2026 is not a leap year
    for (const w of ['recently', 'lately', 'soon', 'the other day']) expect(parsePeriod(`spending ${w}`, T).unresolved.map((u) => u.text)).toEqual([w]);
  });
  it('"may" the verb is not May the month', () => {
    expect(parsePeriod('may I see my balance', T).matches).toEqual([]);
    expect(one('in May', 'past')).toEqual(['2026-05-01', '2026-05-31']);
  });
});
