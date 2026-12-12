import { KNOWN_MERCHANTS } from './lexicon';

/**
 * Phase 20b: Spanish entries for Capture. The reader's rules are English (interpret.ts, dates.ts). A sentence that looks
 * Spanish is first rewritten with the English grammar words those rules know: verbs ("gasté" → "spent"), prepositions
 * ("en Walmart" → "at Walmart"), connectors ("y" → "and") and dates ("ayer", "el 3 de diciembre"). Content words are
 * left as written, so merchant names, category words and split labels stay in Spanish; Spanish category words are in
 * the lexicon. Sentence boundaries are kept, so each draft can show the person's own sentence.
 *
 * A fixed phrase table, not a translator: what it doesn't cover is left for the person to fill in, as in English.
 */

const ACCENT: Record<string, string> = { a: '[aá]', e: '[eé]', i: '[ií]', o: '[oó]', u: '[uúü]' };
const A = (p: string) => p.replace(/[aeiou]/g, (c) => ACCENT[c]!);
const W = (p: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${A(p)})(?![\\p{L}\\p{N}])`, 'giu');

const MONTHS: [string, string][] = [
  ['enero', 'january'], ['febrero', 'february'], ['marzo', 'march'], ['abril', 'april'], ['mayo', 'may'], ['junio', 'june'],
  ['julio', 'july'], ['agosto', 'august'], ['septiembre|setiembre', 'september'], ['octubre', 'october'], ['noviembre', 'november'], ['diciembre', 'december'],
  ['ene', 'jan'], ['feb', 'feb'], ['abr', 'apr'], ['jun', 'jun'], ['jul', 'jul'], ['ago', 'aug'], ['sept?', 'sep'], ['oct', 'oct'], ['nov', 'nov'], ['dic', 'dec'],
];
const MONTH = `(?:${MONTHS.map(([es]) => es).join('|')})\\.?`;
const WEEKDAYS: [string, string][] = [['lunes', 'monday'], ['martes', 'tuesday'], ['miercoles', 'wednesday'], ['jueves', 'thursday'], ['viernes', 'friday'], ['sabado', 'saturday'], ['domingo', 'sunday']];
const WEEKDAY = WEEKDAYS.map(([es]) => es).join('|');
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const monthEn = (s: string) => MONTHS.find(([es]) => new RegExp(`^(?:${es})$`).test(plain(s).replace(/\.$/, '')))?.[1] ?? s;
const weekdayEn = (s: string) => WEEKDAYS.find(([es]) => es === plain(s))?.[1] ?? s;

type Rule = [RegExp, string | ((...m: string[]) => string)];

const merchantLike = new RegExp(`^(?:${KNOWN_MERCHANTS.map((m) => m.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'iu');

const RULES: Rule[] = [
  // dates
  [W(`(?:el )?(?:dia )?(\\d{1,2}) de (${MONTH})(?: (?:de|del) (\\d{4}))?`), (_m, d, mo, yr) => `${monthEn(mo!)} ${d}${yr ? `, ${yr}` : ''}`],
  [W(`(?:el )?(${WEEKDAY}) (?:pasado|anterior)`), (_m, d) => `last ${weekdayEn(d!)}`],
  [W(`(?:el|este) (${WEEKDAY})`), (_m, d) => `on ${weekdayEn(d!)}`],
  [W(`(${WEEKDAY})`), (_m, d) => weekdayEn(d!)],
  [W(`el (?:dia )?(\\d{1,2})(?! de)`), (_m, d) => `the ${d}th`],
  [W(`antier|anteayer|antes de ayer`), 'the day before yesterday'],
  [W(`hace (\\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete) (dias|dia|semanas|semana)`), (_m, n, u) => `${({ un: '1', una: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6', siete: '7' } as Record<string, string>)[plain(n!)] ?? n} ${plain(u!).startsWith('d') ? 'days' : 'weeks'} ago`],
  [W(`ayer (?:en la|por la) (?:manana|tarde|noche)|anoche`), 'yesterday'],
  [W(`hoy (?:en la|por la) (?:manana|tarde|noche)|esta (?:manana|tarde|noche)|hace un rato`), 'today'],
  [W(`hoy`), 'today'],
  [W(`ayer`), 'yesterday'],
  [W(`la semana pasada|el mes pasado|hace poco|el otro dia`), 'recently'],

  // what happened
  [W(`me pagaron|me depositaron|cobre mi|recibi mi`), (m) => (plain(m).endsWith('mi') ? 'received my' : 'got paid')],
  [W(`me (?:devolvieron|reembolsaron|regresaron)`), 'got a refund'],
  [W(`reembolso|devolucion`), 'refund'],
  [W(`(?:transferi|pase|movi|mande) (?:a|hacia) (?:mi |mis )?(?:ahorros?|cuenta de ahorros?)`), 'moved to savings'],
  [W(`(?:ahorre|guarde|aparte) (?:en|a) (?:mi |mis )?(?:ahorros?|cuenta de ahorros?)`), 'saved to savings'],
  [W(`transferi|pase|movi`), 'transferred'],
  [W(`gaste`), 'spent'],
  [W(`pague`), 'paid'],
  [W(`compre`), 'bought'],
  [W(`recibi|cobre|gane`), 'received'],
  [W(`deposite`), 'deposited'],
  [W(`retire|saque`), 'withdrew'],
  [W(`vendi`), 'sold'],
  [W(`me cobraron`), 'got charged'],
  [W(`(?:a|para|hacia) (?:mi|la) tarjeta de credito`), 'toward my credit card'],
  [W(`(?:a|para|hacia) (?:mi|la) tarjeta`), 'toward my card'],
  [W(`tarjeta de credito`), 'credit card'],
  [W(`tarjeta de debito|debito`), 'debit card'],
  [W(`en efectivo|efectivo`), 'cash'],
  [W(`(?:mi )?(?:sueldo|salario|quincena|nomina)`), (m) => (plain(m).startsWith('mi') ? 'my paycheck' : 'paycheck')],

  // amounts: "$18 de café" → "$18 for café"; "sueldo de $1,850" → "paycheck of $1,850"
  [/(\d)\s+(?:d[oó]lares|pesos)?\s*(?:de|para|por|en)\s+(?:el |la |los |las |un |una )?(?=\p{Ll})(?!(?:walmart|target|costco|amazon|starbucks|shell)\b)/giu, '$1 for '],
  [/(?<![\p{L}\p{N}])de(?=\s*\$|\s+\d)/giu, 'of'],
  // prepositions before names and words
  [/(?<![\p{L}\p{N}])(?:con|usando)\s+(?:mi\s+|la\s+|el\s+)?/giu, 'with my '],
  [/(?<![\p{L}\p{N}])desde\s+(?:mi\s+|la\s+|el\s+)?/giu, 'from my '],
  [/(?<![\p{L}\p{N}])en\s+(?:el\s+|la\s+|los\s+|las\s+)?(?=(\S+))/giu, (_m, next) => (/^\p{Lu}/u.test(next!) || merchantLike.test(next!) ? 'at ' : 'on ')],
  [/(?<![\p{L}\p{N}])(?:a|al)\s+(?=\p{Lu})/gu, 'to '],
  // connectors and small words
  [W(`y luego|y despues|luego|despues`), 'then'],
  [W(`y`), 'and'],
  [W(`tambien`), 'also'],
  [W(`mis|mi`), 'my'],
  [W(`yo`), 'I'],
];

const SPANISH_CUE = W(`gaste|pague|compre|recibi|cobre|me pagaron|transferi|pase|movi|deposite|retire|saque|vendi|ahorre|hoy|ayer|anoche|antier|mi|en|de|para|por|con|sueldo|quincena|tarjeta|efectivo`);

/** True when an entry reads as Spanish: inverted punctuation, ñ, or a common Spanish word. */
export function looksSpanishEntry(text: string): boolean {
  if (/[¿¡ñÑ]/.test(text)) return true;
  SPANISH_CUE.lastIndex = 0;
  return SPANISH_CUE.test(text);
}

/** The English grammar words of one Spanish sentence (no sentence breaks are added or removed). */
export function spanishEntryToEnglish(sentence: string): string {
  let t = sentence.replace(/[¿¡]/g, '');
  for (const [re, to] of RULES) t = typeof to === 'string' ? t.replace(re, to) : t.replace(re, to as (...m: string[]) => string);
  return t.replace(/[ \t]+/g, ' ').trim();
}

const BACK: [RegExp, string][] = [
  [/\bthe day before yesterday\b/gi, 'antier'], [/\byesterday\b/gi, 'ayer'], [/\btoday\b/gi, 'hoy'], [/\brecently\b/gi, 'hace poco'],
  [/\b(\d{1,2}) (days|weeks) ago\b/gi, ''], [/\bcredit card\b/gi, 'tarjeta de crédito'], [/\bdebit card\b/gi, 'tarjeta de débito'], [/\bcash\b/gi, 'efectivo'],
  ...WEEKDAYS.map(([es, en]): [RegExp, string] => [new RegExp(`\\blast ${en}\\b`, 'gi'), `el ${es.replace('miercoles', 'miércoles').replace('sabado', 'sábado')} pasado`]),
  ...WEEKDAYS.map(([es, en]): [RegExp, string] => [new RegExp(`\\b(?:on )?${en}\\b`, 'gi'), `el ${es.replace('miercoles', 'miércoles').replace('sabado', 'sábado')}`]),
  ...MONTHS.slice(0, 12).map(([es, en]): [RegExp, string] => [new RegExp(`\\b${en} (\\d{1,2})\\b`, 'gi'), `$1 de ${es.split('|')[0]}`]),
  ...MONTHS.slice(12).map(([es, en]): [RegExp, string] => [new RegExp(`\\b${en} (\\d{1,2})\\b`, 'gi'), `$1 de ${es.replace('?', '')}`]),
  [/\bthe (\d{1,2})th\b/gi, 'el $1'],
];
/** A phrase of the English wording shown back to the person ("“yesterday” could be read two ways"), in Spanish again. */
export function entryPhraseToSpanish(phrase: string): string {
  let t = phrase;
  for (const [re, to] of BACK) {
    if (to === '') t = t.replace(re, (_m, n: string, u: string) => `hace ${n} ${u.startsWith('d') ? (n === '1' ? 'día' : 'días') : (n === '1' ? 'semana' : 'semanas')}`);
    else t = t.replace(re, to);
  }
  return t;
}
