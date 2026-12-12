/**
 * Phase 20b: Spanish questions. Ask's question types, periods and names are read by English rules (intents.ts,
 * period.ts, resolve.ts). A question that looks Spanish is first rewritten into the English words those rules know:
 * question phrases, period words, month and weekday names. Every other word is left exactly as written, so the names of
 * the user's own accounts, categories, payees and scheduled items ("Cuenta de cheques", "Renta") still match their records.
 *
 * This is a fixed phrase table, not a translator: a Spanish question it doesn't cover gets the same honest "can't answer
 * that yet" (with examples) as an English one. Nothing is guessed.
 */

/** Accent-insensitive pattern: each plain vowel also matches its accented form (ñ is written out where needed). */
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
const NUMBERS: Record<string, string> = { un: 'one', una: 'one', uno: 'one', dos: 'two', tres: 'three', cuatro: 'four', cinco: 'five', seis: 'six', siete: 'seven', ocho: 'eight', nueve: 'nine', diez: 'ten', once: 'eleven', doce: 'twelve' };
const N = `(\\d{1,3}|${Object.keys(NUMBERS).join('|')})`;
const num = (s: string) => NUMBERS[s.toLowerCase()] ?? s;
const monthEn = (s: string) => {
  const k = s.toLowerCase().replace(/\.$/, '');
  return MONTHS.find(([es]) => new RegExp(`^(?:${es})$`).test(k))?.[1] ?? s;
};
const weekdayEn = (s: string) => {
  const k = s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  return WEEKDAYS.find(([es]) => es === k)?.[1] ?? s;
};

type Rule = [RegExp, string | ((...m: string[]) => string)];

/** Ordered: longer phrases first. Patterns are written without accents (W adds them). */
const RULES: Rule[] = [
  // dates: "15 de diciembre (de 2026)", "el 1 de dic", "del 1 de diciembre", "al 20 de diciembre"
  [W(`(?:(del?|al|el|para el|antes del|hasta el|desde el) )?(?:dia )?(\\d{1,2}) de (${MONTH})(?: (?:de|del) (\\d{4}))?`), (_m, pre = '', d, mo, yr) => {
    const p = pre.toLowerCase();
    const lead = p === 'al' ? 'to ' : p.startsWith('antes') ? 'before ' : p.startsWith('hasta') ? 'until ' : p.startsWith('desde') ? 'since ' : p ? 'on ' : '';
    return `${lead}${monthEn(mo!)} ${d}${yr ? `, ${yr}` : ''}`;
  }],
  [W(`(?:(desde|en|de) )?(${MONTH})(?: (?:de|del) (\\d{4}))?`), (_m, pre = '', mo, yr) => {
    const p = pre.toLowerCase();
    return `${p === 'desde' ? 'since ' : p ? 'in ' : ''}${monthEn(mo!)}${yr ? ` ${yr}` : ''}`;
  }],
  [W(`(?:el )?(${WEEKDAY}) (?:pasado|anterior)`), (_m, d) => `last ${weekdayEn(d!)}`],
  [W(`(?:el )?(?:proximo|siguiente) (${WEEKDAY})|(?:el )?(${WEEKDAY}) (?:que viene|proximo|siguiente)`), (_m, a, b) => `next ${weekdayEn((a ?? b)!)}`],
  [W(`(?:este|el) (${WEEKDAY})`), (_m, d) => `on ${weekdayEn(d!)}`],
  [W(`(${WEEKDAY})`), (_m, d) => weekdayEn(d!)],
  [W(`(?:(?:en|de|durante) )?(?:los|las) (?:ultimos|ultimas|pasados|pasadas) ${N} (dias|semanas|meses)`), (_m, n, u) => `last ${num(n!)} ${u!.toLowerCase().startsWith('d') ? 'days' : u!.toLowerCase().startsWith('s') ? 'weeks' : 'months'}`],
  [W(`(?:(?:en|de|durante) )?(?:los|las) (?:proximos|proximas|siguientes) ${N} (dias|semanas|meses)`), (_m, n, u) => `next ${num(n!)} ${u!.toLowerCase().startsWith('d') ? 'days' : u!.toLowerCase().startsWith('s') ? 'weeks' : 'months'}`],
  [W(`(?:en )?(?:el )?mes pasado|(?:en )?el mes anterior`), 'last month'],
  [W(`(?:en )?este mes`), 'this month'],
  [W(`(?:en )?el (?:proximo|siguiente) mes|(?:en )?el mes que viene`), 'next month'],
  [W(`(?:en )?la semana pasada|(?:en )?la semana anterior`), 'last week'],
  [W(`(?:en )?esta semana`), 'this week'],
  [W(`(?:en )?la (?:proxima|siguiente) semana|(?:en )?la semana que viene`), 'next week'],
  [W(`(?:en )?el ano pasado|(?:en )?el año pasado`), 'last year'],
  [W(`(?:en )?este ano|(?:en )?este año`), 'this year'],
  [W(`(?:a |al )?(?:fin|final) (?:de|del) mes`), 'at the end of the month'],
  [W(`(?:a |para )?fin de mes`), 'at the end of the month'],
  [W(`pasado mañana`), 'in two days'],
  [W(`(?:dentro de|en) ${N} (dias|semanas)`), (_m, n, u) => `in ${num(n!)} ${u!.toLowerCase().startsWith('d') ? 'days' : 'weeks'}`],
  [W(`hace ${N} (dias|semanas)`), (_m, n, u) => `${num(n!)} ${u!.toLowerCase().startsWith('d') ? 'days' : 'weeks'} ago`],
  [W(`el (?:dia )?(\\d{1,2})(?! de)`), (_m, d) => `the ${d}th`],
  [W(`hoy`), 'today'],
  [W(`mañana`), 'tomorrow'],
  [W(`ayer`), 'yesterday'],
  [W(`ultimamente`), 'lately'],
  [W(`recientemente|hace poco`), 'recently'],
  [W(`pronto`), 'soon'],

  // question phrases (longest first)
  [W(`que pasa(?:ria)? si`), 'what if'],
  [W(`que (?:pasa|sucede|ocurre) (?:el|on)`), 'what happens on'],
  [W(`(?:cuanto|cuanta plata|cuanto dinero) (?:tengo )?disponible para gastar`), 'what is my safe to spend'],
  [W(`(ha cambiado|cambio|ha bajado|bajo|ha subido|subio) (?:mi |el )?disponible para gastar`), (_m, v) => {
    const k = v!.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
    return `did my safe to spend ${/baj/.test(k) ? 'go down' : /sub/.test(k) ? 'go up' : 'change'}`;
  }],
  [W(`(?:mi |el )?disponible para gastar`), 'safe to spend'],
  [W(`cuanto (?:dinero )?puedo gastar`), 'how much can i spend'],
  [W(`(?:que|cual es mi|cual es el) saldo (?:proyectado )?mas bajo`), 'what is my lowest projected balance'],
  [W(`saldo (?:proyectado )?mas bajo`), 'lowest projected balance'],
  [W(`que tan bajo`), 'how low'],
  [W(`(?:que|cuales) facturas vencen`), 'what bills are due'],
  [W(`que (?:tengo que|debo) pagar`), 'what do i have to pay'],
  [W(`que (?:viene|se viene)|lo que viene`), 'what is coming up'],
  [W(`cuando vence (?:el |la |mi )?(.+?)(?=[?.!]|$)`), (_m, x) => `when is ${x} due`],
  [W(`cuando (?:se )?pago (?:el |la |mi )?`), 'when do i pay '],
  [W(`cuanto es (?:el |la |mi )`), 'how much is my '],
  [W(`cuando (?:me pagan|cobro|recibo mi sueldo)`), 'when do i get paid'],
  [W(`(?:mi )?(?:proximo|siguiente) (?:sueldo|pago de nomina|cheque|deposito|ingreso)|(?:mi )?(?:proxima|siguiente) quincena`), 'next paycheck'],
  [W(`como va (?:mi|el)`), 'how is my'],
  [W(`me (?:alcanza|da) para`), 'can i afford'],
  [W(`(?:puedo )?permitirme`), 'can i afford'],
  [W(`puedo (?:pagar|comprar)`), 'can i afford'],
  [W(`puedo gastar`), 'can i spend'],
  [W(`(?:me voy a quedar|me quedare|me quedaria|voy a quedarme) sin (?:dinero|plata|fondos)`), 'will i run out of money'],
  [W(`quedarme sin (?:dinero|plata|fondos)`), 'run out of money'],
  [W(`(?:quedara|quedar|quedare|quedo|estara|estare|ira|voy a estar|va a estar|voy a quedar|va a quedar|quedaria) en (?:negativo|rojo|numeros rojos)`), 'go negative'],
  [W(`sobregir\\p{L}*`), 'overdrawn'],
  [W(`me va a faltar (?:dinero)?|me faltara (?:dinero)?|voy a estar corto`), 'am i going to be short'],
  [W(`(?:cuanto|cuanta plata) (?:le )?debo`), 'how much do i owe'],
  [W(`cuanto (?:tengo|hay) en`), 'how much is in'],
  [W(`que hay en (?:mi|mis)`), 'what is in my'],
  [W(`cuanto (?:dinero )?tendre`), 'how much will i have'],
  [W(`cuanto (?:dinero )?tenia`), 'how much did i have'],
  [W(`cuanto (?:dinero |efectivo )?tengo`), 'how much do i have'],
  [W(`cuanto (?:gaste|he gastado)`), 'how much did i spend'],
  [W(`cuanto (?:gane|recibi|he ganado|me pagaron|ingrese)`), 'how much did i earn'],
  [W(`(?:en que|donde) (?:gaste|he gastado) mas`), 'what did i spend most on'],
  [W(`a donde (?:se fue|fue) mi dinero|en que se fue mi dinero`), 'where did my money go'],
  [W(`(?:cuantas|cuantos) veces`), 'how many times'],
  [W(`cuantas|cuantos`), 'how many'],
  [W(`con que frecuencia`), 'how often'],
  [W(`por que`), 'why'],
  [W(`cual(?:es)? (?:es|son|fue|fueron) (?:mi|mis)`), 'what is my'],
  [W(`que (?:es|son) (?:mi|mis)`), 'what is my'],
  [W(`cuando`), 'when'],
  [W(`cuanto`), 'how much'],
  [W(`(?:muestrame|muestra|mostrar|ver|busca|buscar|encuentra|lista|listar|enumera)`), 'show'],
  [W(`(?:deberia|debo|me conviene|me recomiendas|recomiendas) (?:pagar|ahorrar|invertir|comprar)`), 'should i'],
  [W(`(?:consejo|asesoria|recomienda\\p{L}*|puntaje crediticio|historial crediticio)`), 'advice'],
  [W(`en que invertir|donde invertir`), 'what should i invest in'],

  // topic words
  [W(`(?:actividad|movimientos?|gastos?|cargos?|algo) (?:inusual(?:es)?|raros?|extranos?)`), 'unusual activity'],
  [W(`inusual(?:es)?|raros?|extranos?`), 'unusual'],
  [W(`(?:me )?cobraron dos veces|cobro doble|doble cobro|cargos? duplicados?`), 'charged twice'],
  [W(`duplicad\\p{L}*`), 'duplicate'],
  [W(`pagos? (?:recurrentes?|repetidos?)|cargos? recurrentes?|facturas? recurrentes?`), 'recurring payments'],
  [W(`pagos? repetidos?`), 'repeated payments'],
  [W(`suscripciones`), 'subscriptions'],
  [W(`suscripcion`), 'subscription'],
  [W(`cambios? en (?:mis |los )?gastos|(?:mis )?gastos (?:han )?subido`), 'spending changes'],
  [W(`(?:por|cada) categoria`), 'by category'],
  [W(`(?:por|cada) (?:comercio|beneficiario|tienda)`), 'by payee'],
  [W(`(?:por|cada) cuenta`), 'by account'],
  [W(`(?:cada|por) mes|mes a mes|mensuales?`), 'each month'],
  [W(`historial de gastos`), 'spending history'],
  [W(`categorias`), 'categories'],
  [W(`categoria`), 'category'],
  [W(`(?:mas grandes?|mayor(?:es)?|mas caros|mas caras)`), 'largest'],
  [W(`promedio`), 'average'],
  [W(`compar\\p{L}*`), 'compare'],
  [W(`contra|frente a`), 'vs'],
  [W(`presupuestos?`), 'budget'],
  [W(`patrimonio neto`), 'net worth'],
  [W(`copias? de seguridad|respaldos?|respald\\p{L}*`), 'backup'],
  [W(`(?:saldo|deuda) de (?:la |mi )?tarjeta(?: de credito)?`), 'card balance'],
  [W(`saldos`), 'balances'],
  [W(`saldo`), 'balance'],
  [W(`deudas?`), 'debt'],
  [W(`(?:le )?debo|adeudo`), 'owe'],
  [/(?<![\p{L}\p{N}])gasto(?=\s*\$|\s+\d)/giu, 'spend'],
  [/(?<![\p{L}\p{N}])recibo(?=\s*\$|\s+\d)/giu, 'get'],
  [W(`facturas|recibos|cuentas por pagar`), 'bills'],
  [W(`factura|recibo`), 'bill'],
  [W(`vencen|vence|vencimiento`), 'due'],
  [W(`proximos|proximas|pendientes`), 'upcoming'],
  [W(`movimientos|transacciones`), 'transactions'],
  [W(`movimiento|transaccion`), 'transaction'],
  [W(`compras (?:en|de)`), 'purchases at'],
  [W(`compras`), 'purchases'],
  [W(`pagos (?:a|de)`), 'payments to'],
  [W(`pagos`), 'payments'],
  [W(`ingresos?`), 'income'],
  [W(`gane|ganado|recibi|recibido|me pagaron`), 'earned'],
  [W(`gaste|gastado`), 'spent'],
  [W(`gasto|gastos`), 'spending'],
  [W(`gastar`), 'spend'],
  [W(`omito|omitir|me salto|salto|saltar|no pago`), 'skip'],
  [W(`muevo|mover|cambio de fecha|pospongo|posponer|aplazo|retraso`), 'move'],
  [W(`cobro`), 'get'],
  [W(`cambio|cambiado|cambiaron`), 'changed'],
  [W(`bajo|bajado|disminuyo`), 'went down'],
  [W(`subio|subido|aumento`), 'went up'],
  [W(`explica\\p{L}*`), 'explain'],
  [W(`(?:esta|es|estara) (?:tan |muy )?(?:bajo|baja)`), 'is low'],
  [W(`mis|mi`), 'my'],
  [W(`hay`), 'is there'],
  [W(`mas`), 'more'],
  [W(`menos`), 'less'],
  [/^\s*qu[eé](?![\p{L}\p{N}])/iu, 'what'],
  [W(`que`), 'than'],
];

const BACK: [RegExp, string][] = [
  [/\brecently\b/gi, 'recientemente'], [/\blately\b/gi, 'últimamente'], [/\bsoon\b/gi, 'pronto'],
  ...MONTHS.slice(0, 12).map(([es, en]): [RegExp, string] => [new RegExp(`\\b${en}\\b`, 'gi'), es.split('|')[0]!]),
];
/** A fragment of the English wording quoted back in a Spanish answer ("“february 30” isn't a date"): in Spanish again. */
export function backToSpanish(fragment: string): string {
  let t = fragment;
  for (const [re, to] of BACK) t = t.replace(re, to);
  return t;
}

/** "desde/con/en" before a capitalised name: the English rules read "from"/"at" before a payee or account. */
const BEFORE_NAME: Rule[] = [
  [/(?<![\p{L}\p{N}])(?:desde|con)\s+(?:(?:la|el|mi|my)\s+)?(?=\p{Lu})/gu, 'from '],
  [/(?<![\p{L}\p{N}])en\s+(?:(?:la|el|mi|my)\s+)?(?=\p{Lu})/gu, 'at '],
  [/(?<![\p{L}\p{N}])(?:a|para)\s+(?:(?:la|el|mi|my)\s+)?(?=\p{Lu})/gu, 'to '],
];

const SPANISH_CUE = W(`cuanto|cuanta|cuantos|cuantas|cuando|que|como|cual|cuales|donde|tengo|tendre|gaste|gasto|gastos|puedo|hay|mis?|por|para|disponible|presupuesto|suscripciones|ingresos|debo|saldo|facturas|vencen|vence|semana|mes|hoy|ayer|muestrame|muestra|actividad|pasa`);

/** True when the question reads as Spanish: inverted punctuation, ñ, or a common Spanish question word. */
export function looksSpanish(text: string): boolean {
  if (/[¿¡ñÑ]/.test(text)) return true;
  SPANISH_CUE.lastIndex = 0;
  return SPANISH_CUE.test(text);
}

/**
 * The English wording of a Spanish question, for the English rules. Names stay as written. Question marks are kept
 * (the rules read "?" as "this is a question, not a record").
 */
export function spanishToEnglish(text: string): string {
  let t = text.replace(/[¿¡]/g, '');
  // "dic." etc. stay readable; numbers in words before units are handled by the rules
  for (const [re, to] of RULES) t = typeof to === 'string' ? t.replace(re, to) : t.replace(re, to as (...m: string[]) => string);
  // what is left of "desde/con/en/a" before a name, then "desde" before a date
  for (const [re, to] of BEFORE_NAME) t = t.replace(re, to as string);
  t = t.replace(W('desde'), 'since');
  return t.replace(/\s+/g, ' ').trim();
}

/** The text the English rules read: the question itself, or its English wording when it reads as Spanish. */
export function forRules(text: string): string {
  return looksSpanish(text) ? spanishToEnglish(text) : text;
}
