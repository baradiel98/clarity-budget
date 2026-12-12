import { addDays, daysInMonth, endOfMonth, formatShortDate, isValidISO, monthNameLong, startOfMonth, toISO, weekday, type ISODate, tr } from '@clarity/shared';
import type { Period } from './types';

/**
 * Phase 7A: dates and periods in questions, resolved against the user's local today. Independent of Capture's date
 * reader (which leans to the past, as a record's date usually is): a question can be about the past or the future, so
 * the caller says which way a date without a year should lean.
 *
 * Conventions (documented in docs/ask.md):
 *  - A week runs Monday to Sunday. Every answer shows the exact dates.
 *  - "last N days" / "past N days" end today and include it; "next N days" start today.
 *  - "last N months" are the N full calendar months before this one.
 *  - A month or day without a year is in this year; with lean 'past' a date still ahead goes to last year, and with lean
 *    'future' a date already gone goes to next year. Lean 'any' keeps this year.
 *  - Numeric dates are read as month/day (US); one that could be read either way (3/4) is reported as ambiguous.
 *  - Vague words ("recently", "lately", "soon") are reported as unresolved: they never become a guessed range.
 */
export type Lean = 'past' | 'future' | 'any';

export interface PeriodMatch {
  start: number;
  end: number;
  text: string;
  /** A single day ("yesterday", "Dec 3") or a range. */
  kind: 'day' | 'range';
  period: Period;
  /** Set when the text could mean two different dates (3/4 = March 4 or April 3). */
  alternatives?: Period[];
}

export interface PeriodParse {
  matches: PeriodMatch[];
  /** Time words that could not be turned into dates ("recently", "Feb 30"). */
  unresolved: { start: number; end: number; text: string }[];
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const WEEKDAYS: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, a: 1, an: 1 };
const MONTH_RE = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
const DAY_RE = '(\\d{1,2})(?:st|nd|rd|th)?';

const y = (d: ISODate) => Number(d.slice(0, 4));
const m = (d: ISODate) => Number(d.slice(5, 7));
const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s);

export function monthPeriod(year: number, month: number): Period {
  const from = toISO(year, month, 1);
  return { from, to: endOfMonth(from), label: tr(`${monthNameLong(month)} ${year}`, `${monthNameLong(month)} de ${year}`) };
}
export function dayPeriod(date: ISODate): Period {
  return { from: date, to: date, label: tr(`${formatShortDate(date)}, ${y(date)}`, `${formatShortDate(date)} de ${y(date)}`) };
}
export function rangePeriod(from: ISODate, to: ISODate): Period {
  if (from === to) return dayPeriod(from);
  const sameYear = y(from) === y(to);
  if (sameYear && from === startOfMonth(from) && to === endOfMonth(from)) return monthPeriod(y(from), m(from));
  if (sameYear && m(from) === m(to)) return { from, to, label: tr(`${formatShortDate(from)}-${Number(to.slice(8, 10))}, ${y(to)}`, `del ${Number(from.slice(8, 10))} al ${formatShortDate(to)} de ${y(to)}`) };
  if (sameYear) return { from, to, label: tr(`${formatShortDate(from)} to ${formatShortDate(to)}, ${y(to)}`, `del ${formatShortDate(from)} al ${formatShortDate(to)} de ${y(to)}`) };
  return { from, to, label: tr(`${formatShortDate(from)}, ${y(from)} to ${formatShortDate(to)}, ${y(to)}`, `del ${formatShortDate(from)} de ${y(from)} al ${formatShortDate(to)} de ${y(to)}`) };
}

/** Monday of the week containing `d`. */
const weekStart = (d: ISODate) => addDays(d, -((weekday(d) + 6) % 7));

function leanYear(month: number, day: number, today: ISODate, lean: Lean): number {
  const ty = y(today);
  const dd = Math.min(day, daysInMonth(ty, month));
  const thisYear = toISO(ty, month, dd);
  if (lean === 'past' && thisYear > today) return ty - 1;
  if (lean === 'future' && thisYear < today) return ty + 1;
  return ty;
}
function leanMonthYear(month: number, today: ISODate, lean: Lean): number {
  const ty = y(today);
  const tm = m(today);
  if (lean === 'past' && month > tm) return ty - 1;
  if (lean === 'future' && month < tm) return ty + 1;
  return ty;
}
function validDay(year: number, month: number, day: number): ISODate | null {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  const d = toISO(year, month, day);
  return isValidISO(d) ? d : null;
}

type Hit = { start: number; end: number; text: string; kind: 'day' | 'range'; period: Period | null; alternatives?: Period[] };
type Rule = { re: RegExp; make: (mm: RegExpExecArray, today: ISODate, lean: Lean) => Omit<Hit, 'start' | 'end' | 'text'> };

const dayHit = (d: ISODate | null): Omit<Hit, 'start' | 'end' | 'text'> => ({ kind: 'day', period: d ? dayPeriod(d) : null });
const rangeHit = (from: ISODate, to: ISODate): Omit<Hit, 'start' | 'end' | 'text'> => ({ kind: 'range', period: rangePeriod(from, to) });

/** A single date phrase (used inside ranges as well). */
function singleDate(s: string, today: ISODate, lean: Lean): { date: ISODate | null; alternatives?: ISODate[] } | undefined {
  const t = s.trim().toLowerCase();
  if (t === 'today' || t === 'now') return { date: today };
  if (t === 'tomorrow') return { date: addDays(today, 1) };
  if (t === 'yesterday') return { date: addDays(today, -1) };
  let mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (mm) return { date: validDay(Number(mm[1]), Number(mm[2]), Number(mm[3])) };
  mm = new RegExp(`^${MONTH_RE}\\s+${DAY_RE}(?:,?\\s+(\\d{4}))?$`).exec(t);
  if (mm) { const mo = MONTHS[mm[1]!]!; const d = Number(mm[2]); return { date: validDay(mm[3] ? Number(mm[3]) : leanYear(mo, d, today, lean), mo, d) }; }
  mm = new RegExp(`^(?:the\\s+)?${DAY_RE}\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s+(\\d{4}))?$`).exec(t);
  if (mm) { const mo = MONTHS[mm[2]!]!; const d = Number(mm[1]); return { date: validDay(mm[3] ? Number(mm[3]) : leanYear(mo, d, today, lean), mo, d) }; }
  mm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(t);
  if (mm) {
    const a = Number(mm[1]); const b = Number(mm[2]);
    const year = (mo: number, d: number) => (mm![3] ? (mm![3].length === 2 ? 2000 + Number(mm![3]) : Number(mm![3])) : leanYear(mo, d, today, lean));
    const first = validDay(year(a, b), a, b);
    if (a !== b && a <= 12 && b <= 12) {
      const second = validDay(year(b, a), b, a);
      return { date: first, alternatives: [first, second].filter((x): x is ISODate => !!x) };
    }
    return { date: first };
  }
  mm = /^the\s+(\d{1,2})(?:st|nd|rd|th)$/.exec(t);
  if (mm) {
    const d = Number(mm[1]);
    let year = y(today); let mo = m(today);
    const here = validDay(year, mo, d);
    if (here && lean === 'past' && here > today) { mo -= 1; if (mo === 0) { mo = 12; year -= 1; } }
    if (here && lean === 'future' && here < today) { mo += 1; if (mo === 13) { mo = 1; year += 1; } }
    return { date: validDay(year, mo, d) };
  }
  mm = /^(next|this|last|on)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.exec(t);
  if (mm) {
    const wd = WEEKDAYS[mm[2]!]!;
    const which = mm[1] ?? '';
    const back = which === 'last' || (which !== 'next' && which !== 'this' && lean === 'past');
    let d = back ? addDays(today, -1) : which === 'next' ? addDays(today, 1) : today;
    while (weekday(d) !== wd) d = addDays(d, back ? -1 : 1);
    return { date: d };
  }
  return undefined;
}

const DATE_TOKEN = `(?:today|tomorrow|yesterday|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\/\\d{1,2}(?:\\/(?:\\d{4}|\\d{2}))?|${MONTH_RE}\\s+${DAY_RE}(?:,?\\s+\\d{4})?|(?:the\\s+)?${DAY_RE}\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s+\\d{4})?|the\\s+\\d{1,2}(?:st|nd|rd|th)|(?:(?:next|this|last|on)\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))`;

function wholeMonthOrDay(s: string, today: ISODate, lean: Lean, end: boolean): ISODate | null | undefined {
  const one = singleDate(s, today, lean);
  if (one) return one.alternatives && one.alternatives.length > 1 ? null : one.date;
  const mm = new RegExp(`^${MONTH_RE}(?:\\s+(\\d{4}))?$`).exec(s.trim().toLowerCase());
  if (mm) {
    const mo = MONTHS[mm[1]!]!;
    const p = monthPeriod(mm[2] ? Number(mm[2]) : leanMonthYear(mo, today, lean), mo);
    return end ? p.to : p.from;
  }
  return undefined;
}

const RULES: Rule[] = [
  // explicit ranges first
  {
    re: new RegExp(`\\b(?:from|between)\\s+(${DATE_TOKEN}|${MONTH_RE}(?:\\s+\\d{4})?)\\s+(?:to|and|until|through|thru|-|–)\\s+(${DATE_TOKEN}|${MONTH_RE}(?:\\s+\\d{4})?)`, 'gi'),
    make: (mm, today, lean) => {
      const parts = /^(?:from|between)\s+(.+?)\s+(?:to|and|until|through|thru|-|–)\s+(.+)$/i.exec(mm[0]);
      const a = parts ? wholeMonthOrDay(parts[1]!, today, lean, false) : null;
      const b = parts ? wholeMonthOrDay(parts[2]!, today, lean, true) : null;
      if (!a || !b || b < a) return { kind: 'range', period: null };
      return rangeHit(a, b);
    },
  },
  {
    re: new RegExp(`\\bsince\\s+(${DATE_TOKEN}|${MONTH_RE}(?:\\s+\\d{4})?)`, 'gi'),
    make: (mm, today) => {
      const a = wholeMonthOrDay(mm[0].replace(/^since\s+/i, ''), today, 'past', false);
      return a && a <= today ? rangeHit(a, today) : { kind: 'range', period: null };
    },
  },
  {
    re: new RegExp(`\\b(?:until|through|thru|before|between now and)\\s+(${DATE_TOKEN}|the end of (?:the|this) month|${MONTH_RE}(?:\\s+\\d{4})?)`, 'gi'),
    make: (mm, today) => {
      const before = /^before\s/i.test(mm[0]);
      const rest = mm[0].replace(/^(?:until|through|thru|before|between now and)\s+/i, '');
      const end = /end of (?:the|this) month/i.test(rest) ? endOfMonth(today) : wholeMonthOrDay(rest, today, 'future', !before);
      // "before Dec 31" stops the day before; "until/through Dec 31" includes it
      const b = end && before ? addDays(end, -1) : end;
      return b && b >= today ? rangeHit(today, b) : { kind: 'range', period: null };
    },
  },
  { re: /\b(?:the\s+)?(?:last|past|previous)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+days?\b/gi, make: (mm, today) => { const n = num(mm[1]!); return n >= 1 ? rangeHit(addDays(today, -(n - 1)), today) : { kind: 'range', period: null }; } },
  { re: /\b(?:the\s+)?(?:next|coming)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+days?\b/gi, make: (mm, today) => { const n = num(mm[1]!); return n >= 1 ? rangeHit(today, addDays(today, n - 1)) : { kind: 'range', period: null }; } },
  { re: /\b(?:the\s+)?(?:last|past|previous)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+weeks?\b/gi, make: (mm, today) => { const n = num(mm[1]!); return n >= 1 ? rangeHit(addDays(today, -(7 * n - 1)), today) : { kind: 'range', period: null }; } },
  { re: /\b(?:the\s+)?(?:next|coming)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+weeks?\b/gi, make: (mm, today) => { const n = num(mm[1]!); return n >= 1 ? rangeHit(today, addDays(today, 7 * n - 1)) : { kind: 'range', period: null }; } },
  {
    re: /\b(?:the\s+)?(?:last|past|previous)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/gi,
    make: (mm, today) => {
      const n = num(mm[1]!);
      if (n < 1) return { kind: 'range', period: null };
      const lastEnd = addDays(startOfMonth(today), -1);
      let from = startOfMonth(lastEnd);
      for (let i = 1; i < n; i++) from = startOfMonth(addDays(from, -1));
      return rangeHit(from, lastEnd);
    },
  },
  { re: /\bthis\s+week\b/gi, make: (_, today) => rangeHit(weekStart(today), addDays(weekStart(today), 6)) },
  { re: /\b(?:last|previous)\s+week\b/gi, make: (_, today) => rangeHit(addDays(weekStart(today), -7), addDays(weekStart(today), -1)) },
  { re: /\bnext\s+week\b/gi, make: (_, today) => rangeHit(addDays(weekStart(today), 7), addDays(weekStart(today), 13)) },
  { re: /\b(?:the\s+)?end\s+of\s+(?:the|this)\s+month\b|\bmonth[-\s]end\b/gi, make: (_, today) => dayHit(endOfMonth(today)) },
  { re: /\bthis\s+month\b/gi, make: (_, today) => rangeHit(startOfMonth(today), endOfMonth(today)) },
  { re: /\b(?:last|previous)\s+month\b/gi, make: (_, today) => { const s = startOfMonth(addDays(startOfMonth(today), -1)); return rangeHit(s, endOfMonth(s)); } },
  { re: /\bnext\s+month\b/gi, make: (_, today) => { const s = addDays(endOfMonth(today), 1); return rangeHit(s, endOfMonth(s)); } },
  { re: /\bthis\s+year\b/gi, make: (_, today) => rangeHit(`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`) },
  { re: /\blast\s+year\b/gi, make: (_, today) => { const ly = y(today) - 1; return rangeHit(`${ly}-01-01`, `${ly}-12-31`); } },
  { re: /\bin\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a|an)\s+(days?|weeks?)\b/gi, make: (mm, today) => dayHit(addDays(today, num(mm[1]!) * (mm[2]!.toLowerCase().startsWith('week') ? 7 : 1))) },
  { re: /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a|an)\s+(days?|weeks?)\s+ago\b/gi, make: (mm, today) => dayHit(addDays(today, -num(mm[1]!) * (mm[2]!.toLowerCase().startsWith('week') ? 7 : 1))) },
  // a single date
  {
    re: new RegExp(`\\b${DATE_TOKEN}\\b`, 'gi'),
    make: (mm, today, lean) => {
      const r = singleDate(mm[0], today, lean);
      if (!r) return { kind: 'day', period: null };
      if (r.alternatives && r.alternatives.length > 1) return { kind: 'day', period: null, alternatives: r.alternatives.map(dayPeriod) };
      return dayHit(r.date);
    },
  },
  // a whole month: "in October", "October 2025", "for Sept" ("may" only after in/for/during/of/since or before a year)
  {
    re: new RegExp(`\\b(?:(?:in|for|during|of|over)\\s+)?${MONTH_RE}(?:\\s+(\\d{4}))?\\b`, 'gi'),
    make: (mm, today, lean) => {
      const word = mm[1]!.toLowerCase();
      if (word === 'may' && !/^(?:in|for|during|of|over)\s/i.test(mm[0]) && !mm[2]) return { kind: 'range', period: undefined as unknown as null };
      const mo = MONTHS[word]!;
      return { kind: 'range', period: monthPeriod(mm[2] ? Number(mm[2]) : leanMonthYear(mo, today, lean), mo) };
    },
  },
];

const VAGUE = /\b(recently|lately|soon|a while ago|the other day|some time|sometime|earlier this year|later this year|in a bit|these days)\b/gi;

/**
 * Every date or period phrase in `text`. Longer phrases win over the shorter ones inside them ("between Oct 1 and Oct 15"
 * is one range, not two days).
 */
export function parsePeriod(text: string, today: ISODate, lean: Lean = 'any'): PeriodParse {
  const hits: Hit[] = [];
  const taken: { start: number; end: number }[] = [];
  const overlaps = (s: number, e: number) => taken.some((t) => s < t.end && e > t.start);
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let mm: RegExpExecArray | null;
    while ((mm = rule.re.exec(text))) {
      const start = mm.index;
      const end = start + mm[0].length;
      if (mm[0].length === 0) { rule.re.lastIndex++; continue; }
      if (overlaps(start, end)) continue;
      const made = rule.make(mm, today, lean);
      if (made.period === undefined) continue; // not a date after all (e.g. "may" as a verb)
      hits.push({ start, end, text: mm[0], ...made });
      taken.push({ start, end });
    }
  }
  const unresolved: PeriodParse['unresolved'] = [];
  VAGUE.lastIndex = 0;
  let v: RegExpExecArray | null;
  while ((v = VAGUE.exec(text))) if (!overlaps(v.index, v.index + v[0].length)) unresolved.push({ start: v.index, end: v.index + v[0].length, text: v[0] });
  const matches: PeriodMatch[] = [];
  for (const h of hits.sort((a, b) => a.start - b.start)) {
    if (h.period) matches.push({ start: h.start, end: h.end, text: h.text, kind: h.kind, period: h.period });
    else if (h.alternatives?.length) matches.push({ start: h.start, end: h.end, text: h.text, kind: h.kind, period: h.alternatives[0]!, alternatives: h.alternatives });
    else unresolved.push({ start: h.start, end: h.end, text: h.text });
  }
  return { matches, unresolved };
}
