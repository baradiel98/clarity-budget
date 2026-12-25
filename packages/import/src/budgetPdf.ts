import { currencyDecimals, type Cents, type CurrencyCode } from '@clarity/shared';

/**
 * Phase 43: a monthly budget read from the words of a PDF (deterministic rules, no AI, nothing leaves the device).
 * The app takes the words and their places from the file (budgetPdf.worker.ts); this module, which knows nothing of PDF,
 * finds the lines, the columns and the amounts. It only proposes: the person checks every line before anything is saved.
 */

/** A run of text on a page: `x` its left edge, `y` measured from the TOP of the page (same unit as `w` and `h`). */
export interface PdfText { s: string; x: number; y: number; w: number; h: number; page: number }

export type BudgetEvery = 'week' | 'two-weeks' | 'half-month' | 'month' | 'quarter' | 'year';
/** spending: can become a category budget. The others are shown with the reason they are left out. */
export type BudgetLineKind = 'spending' | 'income' | 'saving' | 'card' | 'total';
export type BudgetColumnUse = 'budget' | 'month' | 'plain' | 'year' | 'actual' | 'total' | 'difference';

export interface BudgetColumn {
  id: string;
  /** The PDF's own words; '' when the column has no heading. */
  label: string;
  use: BudgetColumnUse;
  /** 1–12 for a column of one month. */
  month?: number;
  every?: BudgetEvery;
  /** Lines (not totals) with an amount in it. */
  count: number;
}
export interface BudgetLine {
  id: number;
  name: string;
  section: string | null;
  kind: BudgetLineKind;
  /** Amount as written (positive, in cents), per column id. */
  amounts: Record<string, Cents>;
  /** Columns that were available where this line stands: a missing amount there was left empty on purpose. */
  offered: string[];
  /** "Every week", "/yr"…: how often, when the line says so. */
  every: BudgetEvery | null;
  /** The line names a due date: a bill, which Planning can follow. */
  due: boolean;
  /** The day of the month it says, when it can only mean one day ("due 5th", "3/15"; never "4/5", which can be two). */
  dueDay?: number;
}
export interface BudgetPdf {
  lines: BudgetLine[];
  columns: BudgetColumn[];
  /** Currency codes written in the file ("€", "MXN"); "$" alone says nothing. */
  currencies: CurrencyCode[];
}

// ───────── words ─────────

const L = '(?<![\\p{L}])', R = '(?![\\p{L}])';
const word = (s: string) => new RegExp(`${L}(?:${s})${R}`, 'iu');
const MONTHS: RegExp[] = ['jan(?:uary)?|ene(?:ro)?', 'feb(?:ruary|rero)?', 'mar(?:ch|zo)?', 'apr(?:il)?|abr(?:il)?', 'may(?:o)?', 'june?|junio', 'july?|julio', 'aug(?:ust)?|ago(?:sto)?', 'sept?(?:ember|iembre)?', 'oct(?:ober|ubre)?', 'nov(?:ember|iembre)?', 'dec(?:ember)?|dic(?:iembre)?']
  .map((m) => new RegExp(`^(?:${m})\\.?(?:[ -]?'?(?:\\d{2}|\\d{4}))?$`, 'iu'));
const EVERY: ReadonlyArray<readonly [RegExp, BudgetEvery]> = [
  [word('bi-?weekly|every (?:2|two|other) weeks?|fortnight(?:ly)?|catorcenal|cada (?:2|dos) semanas'), 'two-weeks'],
  [word('semi-?monthly|twice a month|quincenal(?:es|mente)?|(?:por|cada|a la) quincena'), 'half-month'],
  [word('weekly|(?:per|a|every|each) week|semanal(?:es|mente)?|(?:por|a la|cada) semana'), 'week'],
  [word('quarterly|(?:per|every|each) quarter|trimestral(?:es|mente)?|(?:por|cada) trimestre'), 'quarter'],
  [word('yearly|annual(?:ly)?|(?:per|a|every|each) year|per annum|anual(?:es|mente)?|(?:por|al|cada) a[ñn]o'), 'year'],
  [word('monthly|(?:per|a|every|each) month|mensual(?:es|mente)?|(?:por|al|cada) mes'), 'month'],
];
const SLASH: ReadonlyArray<readonly [RegExp, BudgetEvery]> = [[/\/ ?(?:wk|week|sem(?:ana)?)\b\.?/i, 'week'], [/\/ ?(?:mo|mth|month|mes)\b\.?/i, 'month'], [/\/ ?(?:yr|year|a[ñn]o)(?![\p{L}])\.?/iu, 'year'], [/\/ ?(?:qtr|quarter)\b\.?/i, 'quarter']];
const everyOf = (s: string): BudgetEvery | null => (EVERY.find(([re]) => re.test(s)) ?? SLASH.find(([re]) => re.test(s)))?.[1] ?? null;
const bareEvery = (s: string) => { let t = s; for (const [re] of [...EVERY, ...SLASH]) t = t.replace(re, ' '); return t.replace(/[()\s.,/-]/g, '') === ''; };

const TOTAL_RE = new RegExp(`${L}(?:sub-?totals?|(?:grand )?totals?|totales)${R}|^(?:net|neto|(?:ending |starting |final )?balance|saldo|remaining|left ?over|(?:money )?left(?: to spend| to budget)?|surplus|deficit|shortfall|difference|diferencia|restante|sobrante|disponible|queda)${R}`, 'iu');
const ALL_SPENDING_RE = word('expenses?|spending|gastos?|egresos?|overall|grand|general');
const INCOME_RE = word('incomes?|salary|salaries|wages?|pay ?checks?|earnings|take[- ]home(?: pay)?|net pay|ingresos?|sueldos?|salarios?|n[oó]mina|aguinaldo');
const TAX_RE = word('tax(?:es)?|impuestos?|isr');
const SAVING_RE = word('savings?|emergency fund|invest(?:ments?|ing)?|401 ?\\(?k\\)?|ira|roth|retirement|sinking funds?|ahorros?|inversi[oó]n(?:es)?|fondo de emergencias?|afore');
const CARD_RE = word('credit cards?|card payments?|tarjetas?(?: de cr[eé]dito)?');
const DUE_RE = /\bdue\b|\b\d{1,2}(?:st|nd|rd|th)\b|\bvence\b|\bd[ií]a \d{1,2}\b|^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?$/i;
/** `named`: the words are the line's own name, where "1st paycheck" counts paychecks: only "due 1st" or "(1st)" is a day. */
function dueDayOf(s: string, named: boolean): number | null {
  const t = s.trim(), days = new Set<number>();
  const date = /^(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?$/.exec(t);
  if (date) { const a = Number(date[1]), b = Number(date[2]); if (a === b || a > 12 || b > 12) days.add(a > 12 ? a : b); }
  else if (/^\d{1,2}$/.test(t)) { if (!named) days.add(Number(t)); }
  else {
    for (const m of t.matchAll(/\b(?:due|vence)(?: on| el)?(?: the)?(?: d[ií]a)? (\d{1,2})(?![\d/-])|\bd[ií]a (\d{1,2})(?![\d/-])/gi)) days.add(Number(m[1] ?? m[2]));
    for (const m of t.matchAll(named ? /\((?:the )?(\d{1,2})(?:st|nd|rd|th)\)/gi : /\b(\d{1,2})(?:st|nd|rd|th)\b/gi)) days.add(Number(m[1]));
  }
  const [day] = days;
  return days.size === 1 && day! >= 1 && day! <= 31 ? day! : null;
}
const NOISE_RE = /^(?:page|p[aá]gina|p[aá]g\.?|prepared|created|printed|updated|date|fecha|creado|impreso)(?![\p{L}])/iu;
/** Words that head the column of names; they name no section. */
const NAMES_RE = /^(?:categor(?:y|ies)|items?|bills?|names?|descriptions?|expenses?|type|details?|categor[ií]as?|conceptos?|descripci[oó]n|nombre|gastos?|tipo|partida|rubro)$/iu;
const TITLE_RE = word('budget|presupuesto|plan|year|a[ñn]o');

const COLUMN_RE: ReadonlyArray<readonly [RegExp, BudgetColumnUse]> = [
  [word('differences?|variance|remaining|left|over|under|available|diferencias?|restante|queda|disponible|variaci[oó]n'), 'difference'],
  [word('actuals?|spent|real(?:es)?|gastado|ejercido|paid|pagado'), 'actual'],
  [word('budget(?:ed)?|planned|plan|projected|expected|estimated?|goal|target|allocated|assigned|presupuest(?:o|ado)|planead[oa]|previsto|estimado|asignado|meta'), 'budget'],
  [word('yearly|annual|per year|year|anual|a[ñn]o'), 'year'],
  [word('totals?|totales|ytd'), 'total'],
  [word('month|monthly|mes|mensual|amounts?|monto|importe|cantidad|cost|costo|price|value|valor|weekly|semanal|biweekly|quincenal|quarterly|trimestral|usd|mxn'), 'plain'],
];
const DUE_COLUMN_RE = word('due|date|day|fecha|vence|vencimiento|d[ií]a');
const SKIP_COLUMN_RE = /%|^(?:percent(?:age)?|porcentaje|notes?|notas?|#|no\.?|qty|cantidad de)$/i;

function columnOf(text: string): Omit<BudgetColumn, 'count'> | 'due' | 'skip' | null {
  const t = text.trim();
  if (!t || t.length > 32) return null;
  if (SKIP_COLUMN_RE.test(t)) return 'skip';
  const month = MONTHS.findIndex((re) => re.test(t)) + 1;
  const id = t.toLowerCase().replace(/\s+/g, ' ');
  if (month) return { id, label: t, use: 'month', month };
  if (DUE_COLUMN_RE.test(t)) return 'due';
  const use = COLUMN_RE.find(([re]) => re.test(t))?.[1];
  if (!use) return null;
  const every = everyOf(t) ?? (use === 'year' ? 'year' : null);
  return { id, label: t, use, ...(every ? { every } : {}) };
}

// ───────── amounts ─────────

const SYM = '(?:US\\$|MX\\$|CA\\$|A\\$|[$€£¥]|USD|MXN|CAD|AUD|EUR|GBP|JPY)';
const NUM = "(?:\\d{1,3}(?:[.,' ]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?|[.,]\\d{2})";
const AMT = `\\(?[-−–]?\\s?(?:${SYM}\\s?)?[-−–]?\\s?${NUM}(?:\\s?${SYM})?\\)?`;
const AMT_ONLY = new RegExp(`^${AMT}$`);
const AMT_END = new RegExp(`^(.*[^\\d.,$€£¥(−–/-])\\s*(?<![\\d\\p{L}])(${AMT})$`, 'u');
const AMT_START = new RegExp(`^(${AMT})\\s+(\\p{L}.*)$`, 'u');
/** Accounting style writes nothing planned as "$ -". */
const DASH_ZERO = new RegExp(`^${SYM}\\s*[-−–]$`);
const strong = (s: string) => new RegExp(`${SYM}|[.,' ]\\d{3}(?!\\d)|[.,]\\d{2}(?!\\d)`).test(s);
const yearLike = (s: string) => /^(?:19|20)\d\d$/.test(s.trim());

/** A separator before exactly three digits separates thousands; one before one or two digits, at the end, is the decimal mark. */
export function budgetAmount(text: string, currency: CurrencyCode): Cents | null {
  if (DASH_ZERO.test(text.trim())) return 0;
  const s = text.replace(new RegExp(SYM, 'g'), '').replace(/[()\s'−–-]/g, '');
  const m = /^(\d*(?:[.,]\d{3})*)(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const decimals = currencyDecimals(currency);
  const whole = Number(m[1]!.replace(/[.,]/g, '') || '0');
  const cents = whole * 10 ** decimals + (decimals ? Number((m[2] ?? '').padEnd(decimals, '0')) : 0);
  return Number.isSafeInteger(cents) ? cents : null;
}

// ───────── lines and cells ─────────

/** `own`: an amount written in the same run of words as its name, so not necessarily under a heading. */
interface Cell { s: string; x: number; r: number; amount: boolean; own?: boolean }
interface Row { page: number; y: number; h: number; cells: Cell[] }

const clean = (s: string) => s.replace(/[\u00a0\u2007\u2009\u202f\t]/g, ' ').replace(/\s*(?:[.·•_]\s?){3,}\s*|\s*…+\s*/g, '   ');

function rowsOf(items: readonly PdfText[]): Row[] {
  // text with wide holes in it ("Rent ....... 1,450") is several pieces; where each starts is worked out from its length
  const pieces: PdfText[] = [];
  for (const it of items) {
    const s = clean(it.s);
    if (!s.trim()) continue;
    for (const m of s.matchAll(/\S(?:.*?\S)?(?=\s{3,}|\s*$)/g)) pieces.push({ ...it, s: m[0], x: it.x + (it.w * m.index) / s.length, w: (it.w * m[0].length) / s.length });
  }
  pieces.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const rows: { page: number; y: number; h: number; items: PdfText[] }[] = [];
  for (const p of pieces) {
    const last = rows.at(-1);
    if (last && last.page === p.page && Math.abs(p.y - last.y) <= 0.45 * Math.max(p.h, last.h, 6)) last.items.push(p);
    else rows.push({ page: p.page, y: p.y, h: p.h, items: [p] });
  }
  return rows.map(({ page, y, h, items: its }) => {
    const cells: Cell[] = [];
    for (const p of its.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1), gap = last ? p.x - last.r : 0, em = Math.max(p.h, 6);
      // "$" and "1,450.00" stand far apart in accounting style, yet are one amount
      const symbolThenNumber = !!last && new RegExp(`^${SYM}$`).test(last.s) && /^[-−–(]?[\d.,]*\)?$/.test(p.s);
      if (last && (gap <= 0.8 * em || symbolThenNumber)) { last.s += (gap > 0.12 * em ? ' ' : '') + p.s; last.r = p.x + p.w; }
      else cells.push({ s: p.s, x: p.x, r: p.x + p.w, amount: false });
    }
    return { page, y, h, cells: cells.flatMap(splitAmounts) };
  });
}

/** "Rent $1,450.00" in one piece → its name and its amount(s). */
function splitAmounts(c: Cell): Cell[] {
  const s = c.s.replace(/\s+/g, ' ').trim();
  if (AMT_ONLY.test(s) || DASH_ZERO.test(s)) return [{ ...c, s, amount: true }];
  const at = (i: number) => c.x + ((c.r - c.x) * i) / Math.max(1, s.length);
  const out: Cell[] = [];
  let rest = s;
  for (;;) {
    // "$50 a week": the words after the amount say how often, so they stay with the line
    const often = /^(.*\d\)?)(\s?\/ ?\p{L}+\.?|\s\p{L}[\p{L}\d\s]*)$/u.exec(rest);
    if (often && !out.length && bareEvery(often[2]!)) { out.unshift({ s: often[2]!.trim(), x: at(often[1]!.length), r: c.r, amount: false }); rest = often[1]!; continue; }
    if (AMT_ONLY.test(rest)) { out.unshift({ s: rest, x: c.x, r: at(rest.length), amount: true }); return out; }
    const m = AMT_END.exec(rest);
    if (!m) break;
    const text = m[1]!.trim(), amt = m[2]!.trim();
    // a small bare number after words can belong to the name ("Week 2", "Budget 2026"): only the last one may be an amount
    if (!strong(amt) && (out.some((o) => o.amount) || yearLike(amt) || NOISE_RE.test(text) || /^\d$/.test(amt) || word('week|semana|child|car|phone|day|d[ií]a|of|de').test(text.split(' ').at(-1)!))) break;
    out.unshift({ s: amt, x: at(rest.length - amt.length), r: at(rest.length), amount: true, own: true });
    rest = text;
  }
  const first = out.length ? null : AMT_START.exec(rest);
  if (first && strong(first[1]!)) return [{ s: first[1]!, x: c.x, r: at(first[1]!.length), amount: true }, { s: first[2]!, x: at(first[1]!.length + 1), r: c.r, amount: false }];
  return [{ s: rest, x: c.x, r: out.length ? at(rest.length) : c.r, amount: false }, ...out];
}

const tidy = (s: string) => s.replace(/^[\s•·*–-]+|[\s:.;–-]+$/g, '').replace(/\s+/g, ' ');

// ───────── the reading ─────────

interface Head { x: number; r: number; col: Omit<BudgetColumn, 'count'> | 'due' | 'skip' }

export function readBudgetPdf(items: readonly PdfText[], currency: CurrencyCode): BudgetPdf {
  const rows = rowsOf(items);
  const all = rows.flatMap((r) => r.cells.filter((c) => c.amount));
  const mostlyStrong = all.filter((c) => strong(c.s)).length >= 0.6 * all.length;
  for (const r of rows) for (const c of r.cells) if (c.amount && yearLike(c.s) && (mostlyStrong || r.cells.some((o) => !o.amount && (TITLE_RE.test(o.s) || columnOf(o.s) !== null)) || r.cells.every((o) => yearLike(o.s)))) c.amount = false;

  let heads: Head[] = [];
  let sections: { x: number; label: string }[] = [];
  const columns = new Map<string, BudgetColumn>();
  const lines: (BudgetLine & { x: number; label: string })[] = [];

  const setSection = (x: number, label: string, whole: boolean) => { sections = whole ? [{ x, label }] : [...sections.filter((s) => Math.abs(s.x - x) > 40), { x, label }]; };
  const sectionAt = (x: number) => [...sections].filter((s) => s.x <= x + 40).sort((a, b) => b.x - a.x)[0]?.label ?? null;

  for (const row of rows) {
    const text = row.cells.filter((c) => !c.amount);
    if (row.cells.length === text.length) {
      const found = text.map((c) => ({ c, col: columnOf(c.s) }));
      const named = found.filter((f) => f.col !== null);
      if (text.length >= 2 && named.length > 0 && (named.length > 1 || columnOf(text[0]!.s) === null)) {
        // a heading row: its columns replace the ones above them; the words that name no column are the sections
        const cols = named.map((f): Head => ({ x: f.c.x, r: f.c.r, col: f.col! }));
        const from = text[0]!.x, to = text.at(-1)!.r;
        heads = [...heads.filter((h) => h.r < from || h.x > to), ...cols];
        const names = found.filter((f) => f.col === null && !NAMES_RE.test(tidy(f.c.s)));
        if (!names.length) sections = [];
        if (names.length) for (const [i, f] of names.entries()) setSection(f.c.x, tidy(f.c.s), names.length === 1 && i === 0 && from === f.c.x && !lines.some((l) => l.x > to));
      } else if (text.length === 1 && !NOISE_RE.test(text[0]!.s) && !(columnOf(text[0]!.s) && TITLE_RE.test(text[0]!.s))) {
        const s = tidy(text[0]!.s);
        if (s && s.length <= 40 && s.split(' ').length <= 5 && /\p{L}/u.test(s)) setSection(text[0]!.x, s, true);
      }
      continue;
    }
    // side-by-side tables: words that follow an amount begin the next line, unless they only say how often or when it is due
    const parts: { text: Cell[]; amounts: Cell[] }[] = [];
    for (const c of row.cells) {
      const last = parts.at(-1);
      if (c.amount) { if (last) last.amounts.push(c); else parts.push({ text: [], amounts: [c] }); }
      else if (last && (!last.amounts.length || !last.text.length || bareEvery(c.s) || DUE_RE.test(c.s))) last.text.push(c);
      else parts.push({ text: [c], amounts: [] });
    }
    for (const [at, part] of parts.entries()) {
      if (!part.amounts.length) continue;
      const extra = part.text.filter((c) => bareEvery(c.s) || DUE_RE.test(c.s));
      const names = part.text.filter((c) => !extra.includes(c) || (part.text.length === 1 && !bareEvery(c.s)));
      const name = tidy(names.map((c) => tidy(c.s)).join(' · '));
      if (!/\p{L}/u.test(name) || NOISE_RE.test(name) || name.length > 80) continue;
      const x = part.text[0]!.x;
      const near = heads.filter((h) => h.r > part.text[0]!.x).sort((p, q) => p.x - q.x);
      const mine = near.filter((h) => h.x < (parts[at + 1]?.text[0]?.x ?? Infinity));
      // a line with every column filled needs no measuring
      const full = mine.length === part.amounts.length && !part.amounts.some((a) => a.own);
      const amounts: Record<string, Cents> = {};
      let due = part.text.some((c) => DUE_RE.test(c.s)), n = 0, under = false;
      const days = new Set(part.text.flatMap((c) => dueDayOf(c.s, names.includes(c)) ?? []));
      for (const [i, a] of part.amounts.entries()) {
        const off = (h: Head) => Math.min(Math.abs(h.r - a.r), Math.abs(h.x - a.x), Math.abs((h.x + h.r) / 2 - (a.x + a.r) / 2));
        const nearest = [...near].sort((p, q) => off(p) - off(q))[0];
        // A spreadsheet puts words on the left of a cell and numbers on the right, so an amount can stand nearer to the next
        // column's heading than to its own: the heading above it counts, or with none above it, the one before it.
        const over = near.filter((h) => h.x < a.r && h.r > a.x), before = near.filter((h) => h.r <= a.x).at(-1);
        const head = a.own ? (nearest && off(nearest) <= 30 && typeof nearest.col !== 'string' ? nearest : undefined)
          : full ? mine[i] : over.length ? over.sort((p, q) => off(p) - off(q))[0] : before ?? nearest;
        if (head) under = true;
        if (head?.col === 'due') { due = true; const d = dueDayOf(a.s, false); if (d) days.add(d); continue; }
        if (head?.col === 'skip') continue;
        const cents = budgetAmount(a.s, currency);
        if (cents === null) continue;
        n++;
        const col = head ? head.col : { id: `#${n}`, label: '', use: 'plain' as const };
        if (col.id in amounts) continue;
        amounts[col.id] = cents;
        if (!columns.has(col.id)) columns.set(col.id, { ...col, count: 0 });
      }
      if (!Object.keys(amounts).length) continue;
      const section = sectionAt(x);
      const kind: BudgetLineKind = TOTAL_RE.test(name) ? 'total'
        : TAX_RE.test(name) ? 'spending'
          : INCOME_RE.test(name) || (section && INCOME_RE.test(section) && !ALL_SPENDING_RE.test(section)) ? 'income'
            : SAVING_RE.test(name) || (section && SAVING_RE.test(section)) ? 'saving'
              : CARD_RE.test(name) ? 'card' : 'spending';
      const offered = !under ? [] : near.flatMap((h) => (typeof h.col === 'string' ? [] : [h.col.id]));
      lines.push({ id: lines.length, name, label: name, section, kind, amounts, offered, every: everyOf(part.text.map((c) => c.s).join(' ')), due, ...(days.size === 1 ? { dueDay: [...days][0]! } : {}), x });
    }
  }

  // a heading with its own amount ("HOUSING 1,540" above Rent 1,450 and Water 90) repeats what follows it
  const caps = (s: string) => s.toUpperCase() === s && /\p{Lu}{3}/u.test(s);
  for (const [i, l] of lines.entries()) {
    if (l.kind === 'total') continue;
    for (const [id, cents] of Object.entries(l.amounts)) {
      let sum = 0;
      for (let k = i + 1; k < lines.length && cents > 0; k++) {
        const next = lines[k]!;
        if (next.kind === 'total' || !(next.x > l.x + 3 || (caps(l.label) && !caps(next.label)))) break;
        sum += next.amounts[id] ?? 0;
        if (sum === cents && k > i + 1) { l.kind = 'total'; for (let j = i + 1; j < lines.length && lines[j]!.kind !== 'total' && (lines[j]!.x > l.x + 3 || !caps(lines[j]!.label)); j++) lines[j]!.section = l.label; break; }
        if (sum > cents) break;
      }
    }
  }
  for (const l of lines) if (l.kind !== 'total') for (const id of Object.keys(l.amounts)) columns.get(id)!.count++;

  const words = items.map((i) => i.s).join(' ');
  const currencies = ([[/€|\bEUR\b/, 'EUR'], [/£|\bGBP\b/, 'GBP'], [/¥|\bJPY\b/, 'JPY'], [/\bMXN\b|MX\$/, 'MXN'], [/\bUSD\b|US\$/, 'USD'], [/\bCAD\b|CA\$/, 'CAD'], [/\bAUD\b|A\$/, 'AUD']] as const).filter(([re]) => re.test(words)).map(([, c]) => c as CurrencyCode);
  return { lines: lines.map(({ x: _x, label: _l, ...l }) => l), columns: [...columns.values()].filter((c) => c.count > 0), currencies };
}

// ───────── amounts a month ─────────

const USE_ORDER: BudgetColumnUse[] = ['budget', 'month', 'plain', 'year', 'actual', 'total', 'difference'];

/** The column to start with: what was planned; of twelve months, this month's (else the last one before it, else the first). */
export function suggestBudgetColumn(columns: readonly BudgetColumn[], month: number): string | null {
  const best = [...columns].sort((a, b) => USE_ORDER.indexOf(a.use) - USE_ORDER.indexOf(b.use) || b.count - a.count)[0];
  if (!best) return null;
  if (best.use !== 'month') return best.id;
  const months = columns.filter((c) => c.use === 'month');
  const before = months.filter((c) => c.month! <= month).sort((a, b) => b.month! - a.month!)[0];
  return (before ?? [...months].sort((a, b) => a.month! - b.month!)[0]!).id;
}

const PER_YEAR: Record<BudgetEvery, number> = { week: 52, 'two-weeks': 26, 'half-month': 24, month: 12, quarter: 4, year: 1 };
export const perMonth = (cents: Cents, every: BudgetEvery): Cents => Math.round((cents * PER_YEAR[every]) / 12);

/**
 * A line's amount for one month from the chosen column, with how it was written when it had to be converted. A line under
 * another table's headings, which never had this column, uses its own best one; null: the amount was left empty.
 */
export function budgetLineAmount(line: BudgetLine, columns: readonly BudgetColumn[], chosen: string, month: number): { cents: Cents; written: Cents; every: BudgetEvery } | null {
  let id: string | null = chosen;
  if (!(chosen in line.amounts)) id = line.offered.includes(chosen) ? null : suggestBudgetColumn(columns.filter((c) => c.id in line.amounts), month);
  if (id === null) return null;
  const col = columns.find((c) => c.id === id), written = line.amounts[id]!;
  const every = col?.every ?? (col?.use === 'month' ? 'month' : line.every) ?? 'month';
  return { cents: perMonth(written, every), written, every };
}

/**
 * Whether the lines add up to the total the PDF itself gives: a missed or misread line shows here. `differs` only for a
 * total that says it is of all the spending; null when the PDF gives none that can be compared.
 */
export function budgetTotalCheck(pdf: BudgetPdf, chosen: string, month: number): { ok: boolean; statedCents: Cents; readCents: Cents } | null {
  const sum = (kinds: BudgetLineKind[]) => pdf.lines.reduce((n, l) => n + (kinds.includes(l.kind) ? budgetLineAmount(l, pdf.columns, chosen, month)?.cents ?? 0 : 0), 0);
  const sums = [sum(['spending']), sum(['spending', 'saving']), sum(['spending', 'card']), sum(['spending', 'saving', 'card'])];
  const totals = pdf.lines.filter((l) => l.kind === 'total' && !INCOME_RE.test(l.name) && !(l.section && INCOME_RE.test(l.section) && !ALL_SPENDING_RE.test(l.name))).flatMap((l) => { const a = budgetLineAmount(l, pdf.columns, chosen, month); return a && a.cents > 0 ? [{ l, cents: a.cents }] : []; });
  for (const t of totals) if (sums.includes(t.cents)) return { ok: true, statedCents: t.cents, readCents: t.cents };
  const whole = totals.filter((t) => ALL_SPENDING_RE.test(t.l.name)).sort((a, b) => b.cents - a.cents)[0];
  return whole ? { ok: false, statedCents: whole.cents, readCents: sums[3]! } : null;
}

/** The columns a person can choose between: those that stand side by side in some line. */
export const budgetColumnChoices = (pdf: BudgetPdf): BudgetColumn[] => pdf.columns.filter((c) => pdf.lines.some((l) => c.id in l.amounts && Object.keys(l.amounts).length > 1));
