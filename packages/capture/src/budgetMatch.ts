import { KEYWORD_RULES } from '@clarity/import';
import { localizedCategory, type Category, type ID } from '@clarity/shared';
import { CATEGORY_WORDS } from './lexicon';

/**
 * Phase 43: which of the person's categories a line of their own budget means. Rules only. First the names they gave
 * their categories, then words that mean something particular in a budget ("Food" is the groceries; "Gas" under
 * Utilities is the gas bill), then the everyday words Capture knows, then the shops statements know.
 */
export interface BudgetMatch { categoryId: ID; /** The words left some doubt (only the section said it): worth a look. */ check: boolean }

const B = (s: string) => new RegExp(`(?<![\\p{L}])(?:${s})(?![\\p{L}])`, 'iu');
/** In order; the first whose category the person has. A rule without any of its categories stops the search: no guess. */
const BUDGET_WORDS: ReadonlyArray<readonly [RegExp, ...ID[]]> = [
  [B('insurance|seguros?'), 'cat_insurance'],
  [B('hoa|property tax(?:es)?|predial|housing|vivienda|mantenimiento del (?:edificio|departamento)'), 'cat_housing'],
  [B('(?:car|auto|vehicle|student|personal) (?:payments?|loans?)|loans?|debts?|mensualidad(?:es)? del (?:auto|coche|carro)'), 'cat_loans'],
  [B('(?:car|auto|vehicle) (?:maintenance|repairs?)|oil change|registration|transportation|mantenimiento del (?:auto|coche|carro)'), 'cat_transport'],
  [B('pets?|dogs?|cats?|vet|mascotas?|perros?|gatos?'), 'cat_pets'],
  [B('eating out|dining(?: out)?|restaurants?|take ?-?out|comer fuera|restaurantes?|comidas? fuera'), 'cat_dining'],
  [B('food|comida|alimentos|alimentaci[oó]n|groceries|grocery'), 'cat_groceries'],
  [B('trash|garbage|sewer|sewage|water|electric(?:ity)?|power|natural gas|heating|agua|basura|electricidad|luz|calefacci[oó]n'), 'cat_utilities'],
  [B('streaming|netflix|spotify|memberships?|membres[ií]as?'), 'cat_subscriptions'],
  [B('phones?|cell(?:phone)?s?|mobile|wi-?fi|cable|internet|tel[eé]fonos?|celular(?:es)?'), 'cat_internet'],
  [B('gym|fitness|gimnasio'), 'cat_health', 'cat_personal'],
  [B('school|college|tuition|escuela|universidad|clases'), 'cat_education'],
  [B('child ?care|child support|kids?|children|babysitt(?:er|ing)|hijos?|ni[ñn]os'), 'cat_kids'],
  [B('household|home goods|hogar'), 'cat_shopping'],
  [B('fun|hobbies|hobby|diversi[oó]n|pasatiempos?'), 'cat_entertainment'],
  [B('misc(?:ellaneous)?|other|varios|otros?'), 'cat_other'],
];
/** Merchant rules that only make sense for a bank's wording. */
const shops = KEYWORD_RULES.filter(([, id]) => id !== 'cat_paycheck' && id !== 'cat_fees');

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const SMALL = new Set(['and', 'y', 'e', 'the', 'de', 'la', 'el', 'los', 'las', 'or', 'o', 'of', 'for', 'para', 'del']);
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:es|s)$/, '') : w);
const tokens = (s: string) => plain(s).split(' ').filter((w) => w && !SMALL.has(w)).map(stem);

export function matchBudgetLine(line: { name: string; section: string | null }, categories: readonly Category[]): BudgetMatch | null {
  const own = categories.filter((c) => c.kind === 'expense' && !c.archived);
  const has = new Set(own.map((c) => c.id));
  const names = own.map((c) => ({ id: c.id, all: [...new Set([c.name, localizedCategory(c).name])].map((n) => tokens(n)) }));
  const byName = (text: string): ID | null => {
    const t = tokens(text);
    if (!t.length) return null;
    const same = names.find((c) => c.all.some((n) => n.length === t.length && n.every((w) => t.includes(w))));
    if (same) return same.id;
    // every word of a category's name is in the line ("Pet care" in "Pet care for Max"): the longest name wins
    const inside = names.flatMap((c) => c.all.filter((n) => n.length > 0 && n.every((w) => t.includes(w))).map((n) => ({ id: c.id, n: n.length }))).sort((a, b) => b.n - a.n);
    return inside[0]?.id ?? null;
  };
  const byWords = (text: string): ID | null | undefined => {
    for (const rules of [BUDGET_WORDS, CATEGORY_WORDS, shops]) for (const [re, ...ids] of rules) if (re.test(text)) return ids.find((id) => has.has(id)) ?? null;
    return undefined;
  };

  const exact = byName(line.name);
  if (exact) return { categoryId: exact, check: false };
  // "Gas" is the gas bill among the utilities, and fuel anywhere else
  if (/^gas$/i.test(line.name.trim()) && line.section && /utilit|servicio|housing|home|hogar|vivienda/i.test(line.section) && has.has('cat_utilities')) return { categoryId: 'cat_utilities', check: true };
  const byWord = byWords(line.name);
  if (byWord !== undefined) return byWord ? { categoryId: byWord, check: false } : null; // words we know, for a category this person doesn't have: no guess
  if (line.section) {
    const s = byName(line.section) ?? byWords(line.section);
    if (s) return { categoryId: s, check: true };
  }
  return null;
}

/** The name for a category made from a line: as written, but not in capitals. */
export function budgetCategoryName(name: string): string {
  const s = name.split(' · ').at(-1)!.trim().slice(0, 40).trim();
  return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s;
}
