import { onLocale, tr, type CategoryReview, type ID, type Transaction, type WorkspaceData } from '@clarity/shared';
import { validateTransaction } from '@clarity/engine';
import { CommandError, type Ctx } from './commands';
import type { Op } from './ops';

/**
 * Phase 22: "To review". An import files each new row under a category Clarity suggests (or none). Those rows wait here
 * until the user confirms or changes the category.
 *
 * What is stored: one optional word on the imported transaction, `provenance.categoryReview` (why it has that category).
 * Present = waiting; confirming removes it. Nothing else reads it: a waiting transaction counts in every balance, budget
 * and report exactly as before. Transactions imported before this phase have no mark, so they never appear here.
 */
const takesCategory = (t: Pick<Transaction, 'kind' | 'splits'>): boolean =>
  (t.kind === 'expense' || t.kind === 'income' || t.kind === 'refund') && !t.splits?.length;

export const needsCategoryReview = (t: Transaction): boolean => !!t.provenance.categoryReview && takesCategory(t);

/** The same transaction, no longer waiting. */
export function withCategoryReviewed(t: Transaction): Transaction {
  if (!t.provenance.categoryReview) return t;
  const { categoryReview: _done, ...provenance } = t.provenance;
  return { ...t, provenance };
}

/** After an edit in the form (which shows the category): waiting only if there is still a category to choose. */
export const afterEditReviewed = (t: Transaction): Transaction => (takesCategory(t) && t.categoryId === null ? t : withCategoryReviewed(t));

export interface ToReviewItem {
  tx: Transaction;
  why: CategoryReview;
}
export interface ToReviewView {
  count: number;
  /** No category yet: one has to be chosen (or left uncategorized on purpose). */
  uncategorized: ToReviewItem[];
  /** Has a suggested category to confirm or change. */
  suggested: ToReviewItem[];
}

/** Everything waiting, newest first. */
export function buildToReview(data: Pick<WorkspaceData, 'transactions'>): ToReviewView {
  const items = data.transactions
    .filter(needsCategoryReview)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    .map((tx) => ({ tx, why: tx.provenance.categoryReview! }));
  return { count: items.length, uncategorized: items.filter((x) => x.tx.categoryId === null), suggested: items.filter((x) => x.tx.categoryId !== null) };
}

/** How many are waiting; with `batchId`, only those from that import. */
export const toReviewCount = (data: Pick<WorkspaceData, 'transactions'>, batchId?: ID): number =>
  data.transactions.reduce((n, t) => n + (needsCategoryReview(t) && (!batchId || t.provenance.importBatchId === batchId) ? 1 : 0), 0);

/**
 * Confirms each transaction under the category given (the suggested one, another, or null = left uncategorized on
 * purpose). Only the category and the mark change. A transaction no longer waiting (deleted, or confirmed in another tab)
 * is left alone; if that is all of them, refused.
 */
export function confirmCategories(ctx: Ctx, choices: readonly { id: ID; categoryId: ID | null }[]): Op[] {
  const byId = new Map(ctx.data.transactions.map((t) => [t.id, t]));
  const ops: Op[] = [];
  for (const { id, categoryId } of choices) {
    const t = byId.get(id);
    if (!t || !needsCategoryReview(t)) continue;
    const value: Transaction = { ...withCategoryReviewed(t), categoryId, updatedAt: ctx.now };
    const issues = validateTransaction(value, ctx.data.accounts, ctx.data.categories);
    if (issues.length) throw new CommandError(issues);
    ops.push({ t: 'put', table: 'transactions', value });
  }
  if (!ops.length) throw new CommandError([{ field: 'form', message: tr('Nothing left to confirm here.', 'Aquí ya no queda nada por confirmar.') }]);
  return ops;
}

/** Transactions' bulk "change category": files every selected transaction that takes one, which also settles its review. */
export function recategorize(ctx: Ctx, ids: readonly ID[], categoryId: ID | null): Op[] {
  const want = new Set(ids);
  return ctx.data.transactions.filter((t) => want.has(t.id) && takesCategory(t))
    .map((t): Op => ({ t: 'put', table: 'transactions', value: { ...withCategoryReviewed(t), categoryId, updatedAt: ctx.now } }));
}

/** The words, shared by both apps. */
const UI__ = () => ({
  title: tr('To review', 'Por revisar'),
  intro: tr('Confirm the category of each imported transaction, or change it. Your budget and reports already count them under the category shown.', 'Confirma la categoría de cada movimiento importado o cámbiala. Tu presupuesto y tus reportes ya los cuentan en la categoría que se muestra.'),
  line: (n: number) => tr(`${n} imported transaction${n === 1 ? '' : 's'} to review`, `${n} movimiento${n === 1 ? '' : 's'} importado${n === 1 ? '' : 's'} por revisar`),
  sub: tr('Check their categories so your budget and reports are right.', 'Revisa sus categorías para que tu presupuesto y tus reportes sean correctos.'),
  open: tr('Review', 'Revisar'),
  openCategories: tr('Review categories', 'Revisar categorías'),
  needs: tr('Choose a category', 'Elige una categoría'),
  check: tr('Check the category', 'Revisa la categoría'),
  confirm: tr('Confirm', 'Confirmar'),
  leave: tr('Leave uncategorized', 'Dejar sin categoría'),
  confirmAll: (n: number) => tr(`Confirm all ${n}`, `Confirmar las ${n}`),
  confirmShown: (n: number) => tr(`Confirm the ${n} shown`, `Confirmar las ${n} que se ven`),
  why: { memory: tr('Same as last time', 'Igual que la última vez'), rule: tr('Suggested by Clarity', 'Sugerida por Clarity'), none: tr('No suggestion', 'Sin sugerencia') } satisfies Record<CategoryReview, string>,
  confirmed: (n: number) => tr(`${n} ${n === 1 ? 'category' : 'categories'} confirmed`, `${n} ${n === 1 ? 'categoría confirmada' : 'categorías confirmadas'}`),
  confirmedOne: (name: string, category: string) => tr(`${name}: ${category}`, `${name}: ${category}`),
  undo: tr('Confirm category', 'Confirmar categoría'),
  emptyTitle: tr('All caught up', 'Todo al día'),
  empty: tr('Nothing is waiting. Transactions you import from now on appear here until you confirm their category.', 'No hay nada pendiente. Los movimientos que importes a partir de ahora aparecen aquí hasta que confirmes su categoría.'),
  more: (n: number) => tr(`Show ${n} more`, `Mostrar ${n} más`),
});
export let TO_REVIEW_UI = UI__();
onLocale(() => { TO_REVIEW_UI = UI__(); });
/** Rows drawn at a time in each app (a long statement stays quick; "Confirm" never touches rows not shown). */
export const TO_REVIEW_PAGE = 50;
