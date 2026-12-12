/* DOM-free, so the mobile jest scan (apps/mobile/test/spanish-scan.test.tsx) uses the same list. */
/**
 * Phase 20b (owner: "make sure every single part is spanish, I saw some parts in spanglish"): finds English left on a
 * Spanish screen. Every visible text node plus aria-label, placeholder, title and alt is split into words, and a word
 * from this list of common English (UI and budgeting) words that are not also Spanish words is reported.
 * Spanish homographs (a, no, me, he, has, era, ten, van, sea, dice, dime, red, sale, real, plan, total, error, media,
 * once, solo, base, final, normal, simple…) are deliberately left out.
 */
const EN = `the and of to your you yours is are was were be been being this that these those with without for from on at by into
it its it's will would can can't could should must may might all any more most some every each other another add added adding edit edited
delete deleted remove removed save saved cancel close back next done open opens show shows hide account accounts transaction transactions
budget budgets budgeted balance balances spent spend spending income bill bills today tomorrow yesterday month months monthly week weeks weekly
day days daily year years yearly left over under paid due new see view only when what how why which where who here there have had having not
don't doesn't isn't aren't won't didn't if then than but or so as an our we us they them their my about after before until through since also
still yet just now later again change changes changed settings home planning reports report insights recent upcoming scheduled expected
estimated received overdue category categories amount amounts date dates name names note notes search filter none safe afford money cash card
cards owed debt debts savings payment payments payday paycheck paychecks rent groceries dining transport utilities subscriptions subscription
shopping health entertainment travel gifts uncategorized import imported statement statements file files backup backups restore export download
upload lock locked unlock passphrase recovery key keys data sample explore start started continue skip learn help privacy security device
devices phone computer browser light dark theme style language per ago soon already included pending posted cleared matched match review
confirm yes out up down off ready try failed please sorry nothing something everything first last enter choose select tap click press keyboard
shortcut shortcuts question questions answer answers ask tell much many less few too very well good great low high lowest highest average
trend net worth own owe assets asset property vehicle loan loans mortgage investments investment retirement household people person owner
shared everyone mine bank banks fee fees refund transfer transfers split splits merchant merchants payee recurring repeat repeats repeating
schedule paused pause resume archive archived archives unarchive warning warnings shortfall reserve minimum maximum enough short cover covers
covered forecast projected projection recorded record records end ends ending starting opening closing posted lowest because while during
within between across against per instead both either neither such same different only even ever never always often usually sometimes
undo redo copy copied share shared link linked unlinked mark marked keep kept move moved apply applied reset clear cleared update updated
updating loading loaded load saving deleting deleting simulation simulated scenario what-if pay pays paying earn earned earning cost costs
spending everyday rows row column columns table list lists summary details detail more less items item entries entry`;

const WORDS = new Set(EN.split(/\s+/).filter(Boolean).map((w) => w.toLowerCase()));

/** Text that is intentionally the same in both languages (product name, language names, units). */
export const ALLOW = [/^Clarity$/, /^English$/, /^Español$/];

export interface Finding { where: string; text: string; words: string[] }

export function englishWords(text: string): string[] {
  const hits: string[] = [];
  // "ago 2026", "1 may", "ago-sept" are the Spanish month abbreviations for agosto and mayo, not English words
  const t = text.replace(/(?<![\p{L}])(?:ago|may)\.?(?=\s*\d|\s+de\s+\d|[-–])/giu, ' ').replace(/(\d\s*(?:de\s+)?)(?:ago|may)(?![\p{L}])/giu, '$1 ');
  for (const raw of t.split(/[^\p{L}'’-]+/u)) {
    const w = raw.replace(/’/g, "'").replace(/^['-]+|['-]+$/g, '').toLowerCase();
    if (w && WORDS.has(w)) hits.push(w);
  }
  return hits;
}

