import { getLocale, onLocale } from '@clarity/shared';
import type { InsightKind } from './types';

/**
 * Phase 7A: the fixed set of question types Ask Clarity understands, each with the patterns that select it and example
 * phrasings (the documented list; every example is tested). Rules are tried in order and the first match wins. A
 * question that matches none gets an honest "can't answer that" with examples; nothing is guessed.
 */
export type IntentId =
  | 'capture' | 'advice'
  | 'what_if' | 'afford' | 'backup' | 'safe_to_spend' | 'explain_day' | 'lowest_point' | 'next_income' | 'month_end'
  | 'budget' | 'compare' | 'insights' | 'scheduled' | 'upcoming' | 'largest' | 'count_average' | 'spending_by'
  | 'monthly_history' | 'find_transactions' | 'income' | 'spending' | 'balance'
  | 'history_change' | 'run_out' | 'card_owed' | 'subscriptions';

export interface IntentRule {
  id: string;
  intent: IntentId;
  /** Extra fixed parameters of this rule. */
  params?: { insight?: InsightKind; by?: 'category' | 'payee' | 'account'; direction?: 'all' | 'out' | 'in' };
  re: RegExp;
  examples: string[];
}

const Q = String.raw`(?:what(?:'s| is| was| will be)?|how|when|where|which|why|can|could|did|do|does|is|are|will|show|find|list|search|compare|tell)`;

export const INTENT_RULES: IntentRule[] = [
  {
    id: 'advice', intent: 'advice',
    re: /\bshould i\b|\b(?:what|which|where) (?:should i |to )?invest\b|\b(?:advice|advise|recommend\w*|credit score)\b/i,
    examples: ['Should I pay off my card or save?', 'What should I invest in?'],
  },
  {
    id: 'what_if', intent: 'what_if',
    re: /^\s*what if\b|\bwhat would happen if\b|\bwhat happens if\b/i,
    examples: ['What if I skip Rent on Dec 1?', 'What if I move Phone bill to Dec 20?', 'What if I spend $300 on Friday from Everyday Checking?', 'What if Electricity is $150 on Dec 18?'],
  },
  {
    id: 'afford', intent: 'afford',
    re: /(?<!\bmuch )\bcan i (?:afford|buy|spend|pay for)\b|\bafford\b/i,
    examples: ['Can I afford $300 on Friday from Everyday Checking?', 'Can I spend $45 today?'],
  },
  {
    // Phase 8C: Clarity keeps no earlier Safe to Spend or forecast figures, so a change over time can't be explained yet
    id: 'history_change', intent: 'history_change',
    re: /\b(?:safe to spend|forecast|month[- ]end(?: balance)?)\b.*\b(?:change[ds]?|changing|went (?:up|down)|gone (?:up|down)|go (?:up|down)|drop(?:ped|s)?|fall|falls|fell|rise|rises|rose|jump(?:ed|s)?|increase[ds]?|decrease[ds]?|(?:lower|higher|less|more) than|different (?:from|than)|used to be|since)\b|\b(?:change[ds]?|drop(?:ped)?|went (?:up|down)|increased|decreased)\b.*\b(?:safe to spend|forecast|month[- ]end)\b|\bwhat(?:'s| has)? changed\b|^(?!.*\b(?:spen[dt]\w*|income|earn\w*|paid|budget)\b).*\b(?:lower|higher|less|more|different)\s+than\s+(?:yesterday|last week|a week ago|before)\b/i,
    examples: ['Why did my Safe to Spend change?', 'Why did Safe to Spend go down?', 'What changed since yesterday?', 'Why is it lower than last week?'],
  },
  {
    id: 'backup', intent: 'backup',
    re: /\bback\s?up\b|\bbacked up\b|\bbackups?\b/i,
    examples: ['Do I need a backup?', 'When did I last back up?'],
  },
  {
    id: 'safe_to_spend', intent: 'safe_to_spend',
    re: /\bsafe to spend\b|\bhow much (?:can|could) i (?:safely )?spend\b|\bwhat can i (?:safely )?spend\b|\bspending money\b/i,
    examples: ['What is my Safe to Spend?', 'How much can I spend?', 'Why is Safe to Spend so low?'],
  },
  {
    id: 'run_out', intent: 'run_out',
    re: /\brun(?:ning)? (?:out|short)\b|\b(?:go|going|be|end up)\s+(?:into\s+)?(?:the\s+)?(?:negative|overdrawn|in the red|below zero)\b|\boverdra(?:w|wn|ft|fts)\b|\bshortfall\b|\b(?:am i|will i)\s+(?:going to\s+)?(?:be\s+)?(?:short|broke)\b/i,
    examples: ['Will I run out of money?', 'Will I go overdrawn?', 'Am I going to be short this month?', 'Will Everyday Checking go negative?'],
  },
  {
    id: 'card_owed', intent: 'card_owed',
    re: /\b(?:owe|owed|owing)\b|\b(?:credit )?card (?:debt|balance)\b|\bhow much debt\b/i,
    examples: ['How much do I owe on my Rewards Visa?', 'What is my credit card balance?', 'How much do I owe?'],
  },
  {
    id: 'explain_day', intent: 'explain_day',
    re: /\bwhy\b.*\b(?:low|negative|short|drop\w*|below|lower|tight)\b|\bwhat happens on\b|\bwhat(?:'s| is) happening on\b|\bexplain\b/i,
    examples: ['Why is Dec 3 so low?', 'What happens on Dec 1?', 'Why is my balance low on Dec 15?'],
  },
  {
    id: 'lowest_point', intent: 'lowest_point',
    re: /\blowest\b|\blow point\b|\bhow low\b/i,
    examples: ['What is my lowest projected balance?', 'How low will my balance get?'],
  },
  {
    id: 'next_income', intent: 'next_income',
    re: /\bnext (?:pay ?check|payday|pay day|income|salary|deposit)\b|\bwhen (?:do|will) i (?:next )?get paid\b|\bwhen is (?:my )?(?:next )?(?:pay ?check|payday)\b/i,
    examples: ['When is my next paycheck?', 'When do I get paid?'],
  },
  {
    id: 'month_end', intent: 'month_end',
    re: /\b(?:end of (?:the|this) month|month[- ]end)\b/i,
    examples: ['How much will I have at the end of the month?', 'What is my month-end balance?'],
  },
  {
    id: 'budget', intent: 'budget',
    re: /\bbudget\w*\b/i,
    examples: ['How is my budget this month?', 'How much is left in my Groceries budget?', 'Am I over budget in October?'],
  },
  {
    id: 'compare', intent: 'compare',
    re: /\bcompar\w*\b|\bvs\.?\b|\bversus\b|\b(?:more|less)\b.*\bthan\b/i,
    examples: ['Compare spending in October with September', 'Did I spend more in October than in September?', 'Groceries this month vs last month'],
  },
  { id: 'duplicates', intent: 'insights', params: { insight: 'duplicates' }, re: /\bduplicat\w*\b|\bcharged twice\b|\bdouble[- ]charged\b/i, examples: ['Do I have any duplicate charges?', 'Was I charged twice?'] },
  { id: 'unusual', intent: 'insights', params: { insight: 'unusual' }, re: /\bunusual\b|\bodd\b|\bstrange\b|\bweird\b|\bout of the ordinary\b/i, examples: ['Is there any unusual activity?', 'Anything odd in my spending?'] },
  {
    // Phase 8C: subscriptions and recurring payments: what's scheduled in Planning AND what the records show (kept apart).
    // "How much is my X subscription?" / "When is X due?" stay with the scheduled-item question below.
    id: 'subscriptions', intent: 'subscriptions',
    re: /^(?!.*\b(?:how much is|when is|when does)\b).*(?:\bsubscriptions?\b|\brecurring (?:payments?|bills?|charges?)\b|\bregular payments?\b)/i,
    examples: ['What are my subscriptions?', 'Show my subscriptions', 'What recurring payments do I have?'],
  },
  { id: 'recurring', intent: 'insights', params: { insight: 'recurring' }, re: /\brepeated payments?\b/i, examples: ['What repeated payments do I have?', 'Any repeated payments I haven’t scheduled?'] },
  { id: 'spending_changes', intent: 'insights', params: { insight: 'spending' }, re: /\bspending changes?\b|\bchanges? in (?:my )?spending\b|\bspending (?:go(?:ne|ing)? )?up\b|\bspending patterns?\b/i, examples: ['Any spending changes?', 'Has my spending gone up?'] },
  {
    id: 'scheduled', intent: 'scheduled',
    re: /\bwhen is\b.*\bdue\b|\bhow much is (?:my|the)\b|\bwhen do i pay\b|\bwhen (?:is|does) (?:my |the )?\w.*\b(?:due|paid|charged|coming)\b/i,
    examples: ['When is Rent due?', 'How much is my Phone bill?', 'When do I pay Electric?'],
  },
  {
    id: 'upcoming', intent: 'upcoming',
    re: /\bupcoming\b|\bcoming up\b|\b(?:bills?|payments?)\b.*\bdue\b|\bdue\b.*\b(?:this|next)\b|\bwhat (?:do i|bills do i) (?:have|need) to pay\b|\bwhat(?:'s| is) due\b|\bwhat (?:bills|payments)\b/i,
    examples: ['What bills are due this week?', 'What is coming up?', 'What income is coming up in the next 14 days?', 'What do I have to pay before Dec 31?'],
  },
  {
    // Phase 8C: a category ranking, never the largest single purchases (checked before 'largest')
    id: 'top_category', intent: 'spending_by', params: { by: 'category' },
    re: /\b(?:biggest|largest|top|highest|main|most expensive)\b[\w\s]{0,24}\bcategor(?:y|ies)\b|\bcategor(?:y|ies)\b[\w\s]{0,40}\b(?:most|biggest|largest|highest)\b|\bwhich categor(?:y|ies)\b/i,
    examples: ['What is my biggest expense category this month?', 'Which category did I spend the most on last month?', 'Top spending categories in October'],
  },
  { id: 'largest', intent: 'largest', re: /\b(?:largest|biggest|most expensive|top \d+)\b/i, examples: ['What were my largest purchases last month?', 'Biggest purchases this month'] },
  { id: 'count_average', intent: 'count_average', re: /\bhow many\b|\baverage\b|\bhow often\b/i, examples: ['How many times did I go to Costco last month?', 'What is my average purchase at Costco?'] },
  { id: 'by_category', intent: 'spending_by', params: { by: 'category' }, re: /\bby category\b|\b(?:per|each) category\b|\bcategor(?:y|ies) breakdown\b|\bwhat did i spend (?:the )?most on\b|\bwhere did my money go\b/i, examples: ['Spending by category last month', 'Where did my money go this month?'] },
  { id: 'by_payee', intent: 'spending_by', params: { by: 'payee' }, re: /\bby (?:payee|merchant|store)\b|\b(?:per|each) (?:payee|merchant|store)\b|\bwhere did i spend (?:the )?most\b/i, examples: ['Spending by payee in October', 'Where did I spend the most last month?'] },
  { id: 'by_account', intent: 'spending_by', params: { by: 'account' }, re: /\bby account\b|\b(?:per|each) account\b/i, examples: ['Spending by account this month'] },
  { id: 'monthly', intent: 'monthly_history', re: /\b(?:each|every|per) month\b|\bmonth by month\b|\bmonthly (?:spending|history|totals?)\b|\bspending history\b/i, examples: ['Spending each month', 'Show my monthly spending for the last 6 months'] },
  {
    id: 'find', intent: 'find_transactions',
    re: /^\s*(?:show|find|list|search|which)\b|\btransactions?\b|\bpurchases? (?:at|from|in)\b|\bpayments? (?:to|from)\b/i,
    examples: ['Show transactions at Costco last month', 'Find purchases in Groceries this month', 'List transactions from Everyday Checking since October'],
  },
  { id: 'income', intent: 'income', re: /\b(?:earn\w*|income|received|got paid|made)\b/i, examples: ['How much income did I get last month?', 'How much did I earn in October?'] },
  { id: 'spending', intent: 'spending', re: /\b(?:spen[dt]\w*|cost|outgoings)\b/i, examples: ['How much did I spend last month?', 'How much did I spend at Costco in October?', 'How much did I spend on Groceries this month?', 'Spending from Rewards Card last week'] },
  {
    id: 'balance', intent: 'balance',
    re: /\bbalances?\b|\bhow much (?:money )?(?:do|will|did) i have\b|\bhow much (?:is|was|will be) in\b|\bwhat(?:'s| is| was| will be) in my\b|\bhow much cash\b|\bnet worth\b/i,
    examples: ['What is my balance?', 'What is in my Everyday Checking?', 'What was my balance on Nov 1?', 'How much will I have on Dec 15?'],
  },
];

/** Sentences that record something rather than ask: "I spent $45 at Walmart yesterday." */
const QUESTION_START = new RegExp(`^\\s*${Q}\\b`, 'i');
const ENTRY_CUE = /\b(?:spent|paid|bought|got paid|received|earned|transferred|moved|deposited|withdrew|purchased)\b/i;

export function looksLikeEntry(text: string, hasAmount: boolean): boolean {
  if (!hasAmount) return false;
  if (text.trim().endsWith('?') || QUESTION_START.test(text)) return false;
  if (/^\s*what if\b/i.test(text)) return false;
  return ENTRY_CUE.test(text);
}

/** The first rule that matches, or null. */
export function matchIntent(text: string): IntentRule | null {
  return INTENT_RULES.find((r) => r.re.test(text)) ?? null;
}

/** Examples shown when a question isn't understood (one per kind of question), in the app's language. */
const SUPPORTED_EXAMPLES__ = (): string[] => getLocale() === 'es'
  ? [
    '¿Cuánto tengo disponible para gastar?',
    '¿Cuánto tendré el 15 de diciembre?',
    '¿Qué facturas vencen esta semana?',
    '¿Cuánto gasté en Supermercado el mes pasado?',
    'Muestra los movimientos en Costco este mes',
    '¿Cómo va mi presupuesto este mes?',
    '¿Cuándo vence la Renta?',
    '¿Puedo gastar $300 el viernes desde Cuenta de cheques?',
    '¿Qué pasa si omito la Renta del 1 de diciembre?',
    '¿Hay actividad inusual?',
    '¿Me voy a quedar sin dinero?',
    '¿Cuáles son mis suscripciones?',
  ]
  : [
    'What is my Safe to Spend?',
    'How much will I have on Dec 15?',
    'What bills are due this week?',
    'How much did I spend on Groceries last month?',
    'Show transactions at Costco this month',
    'How is my budget this month?',
    'When is Rent due?',
    'Can I afford $300 on Friday from Everyday Checking?',
    'What if I skip Rent on Dec 1?',
    'Is there any unusual activity?',
    'Will I run out of money?',
    'What are my subscriptions?',
  ];
export let SUPPORTED_EXAMPLES: string[] = SUPPORTED_EXAMPLES__();
onLocale(() => { SUPPORTED_EXAMPLES = SUPPORTED_EXAMPLES__(); });
