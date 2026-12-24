import { CheckCheck, ChevronLeft, ListChecks } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { buildToReview, confirmCategories, TO_REVIEW_PAGE, TO_REVIEW_UI, type ToReviewItem } from '@clarity/data';
import { formatShortDate, TERMS, tr } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useUndo } from '../state/changes';
import { useData, useRun } from '../state/session';
import { useUi } from '../state/ui';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { Money } from '../ui/Money';
import { useToast } from '../ui/Toast';
import { LeavingItem, LeavingPart } from '../ui/Unfold';
import { CategorySelect } from './AddTransaction';

/**
 * Phase 22: imported transactions whose category still waits for the user (packages/data toReview.ts). Changing the
 * drop-down only prepares the choice (arrow keys in a closed drop-down change it at every press); Confirm saves it.
 */
export function ToReview() {
  const data = useData();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const ui = useUi();
  const { navigate } = useRouter();
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const [limit, setLimit] = useState(TO_REVIEW_PAGE);
  const [busy, setBusy] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const v = useMemo(() => buildToReview(data), [data]);
  const cats = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const accounts = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const chosen = (x: ToReviewItem) => (x.tx.id in draft ? draft[x.tx.id]! : x.tx.categoryId);

  const uncategorized = v.uncategorized.slice(0, limit);
  const suggested = v.suggested.slice(0, Math.max(0, limit - uncategorized.length));
  const shown = [...uncategorized, ...suggested];
  const ready = suggested.filter((x) => chosen(x) !== null); // "Confirm all": the suggested rows on screen, never one without a category
  const hidden = v.count - shown.length;

  const confirm = async (items: ToReviewItem[]) => {
    if (busy) return;
    setBusy(true);
    const at = shown.findIndex((x) => x.tx.id === items[0]!.tx.id);
    const r = await run((ctx) => confirmCategories(ctx, items.map((x) => ({ id: x.tx.id, categoryId: chosen(x) }))), { undoLabel: TO_REVIEW_UI.undo });
    setBusy(false);
    if (!r.ok) { toast({ message: r.errors.map((e) => e.message).join(' ') }); return; }
    const one = items.length === 1 ? items[0]! : null;
    toast({
      message: one ? TO_REVIEW_UI.confirmedOne(one.tx.merchant, cats.get(chosen(one) ?? '')?.name ?? tr('Uncategorized', 'Sin categoría')) : TO_REVIEW_UI.confirmed(items.length),
      action: { label: tr('Undo', 'Deshacer'), run: undoLast() },
    });
    // the row is gone: keep the keyboard where it was (the next row's Confirm), or on the title when none is left
    requestAnimationFrame(() => {
      const btns = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-confirm]') ?? [])].filter((b) => !b.closest('[inert]')); // not in a row or group that is closing
      (btns.length ? btns[Math.min(at, btns.length - 1)]! : headRef.current)?.focus();
    });
  };

  const row = (x: ToReviewItem) => {
    const { tx } = x;
    const catId = chosen(x);
    const color = tx.kind !== 'income' && catId ? colors.get(catId) : undefined;
    const raw = tx.provenance.rawDescription;
    const name = tx.merchant;
    const label = catId === null ? TO_REVIEW_UI.leave : TO_REVIEW_UI.confirm;
    return (
      <LeavingItem key={tx.id} className="rv-row" testId="review-row">
        <span className={`cat-icon sm cc ${tx.amountCents > 0 ? 'inflow' : ''}`} style={color ? ({ '--cc': color } as CSSProperties) : undefined} aria-hidden><CategoryIcon name={catId ? cats.get(catId)?.icon : undefined} size={15} /></span>
        <div className="rv-what">
          <button className="btn-link rv-name" onClick={(ev) => ui.openTx(tx.id, ev.currentTarget)}>{name}</button>
          <div className="rv-meta">{formatShortDate(tx.date)} · {accounts.get(tx.accountId)?.name}</div>
          {raw && raw.trim().toLowerCase() !== name.trim().toLowerCase() && <div className="rv-raw">{raw}</div>}
        </div>
        <div className={`rv-amt num ${tx.amountCents > 0 ? 'pos' : ''}`}><Money cents={tx.amountCents} currency={accounts.get(tx.accountId)?.currency ?? data.settings.baseCurrency} sign="always" /></div>
        <div className="rv-act">
        <div className="rv-pick">
          <CategorySelect label={tr(`Category for ${name}`, `Categoría de ${name}`)} value={catId} onChange={(c) => setDraft((d) => ({ ...d, [tx.id]: c }))} kind={tx.kind === 'income' ? 'income' : 'expense'} />
          <span className="rv-why">{x.tx.id in draft && draft[x.tx.id] !== tx.categoryId ? tr('Your choice', 'Tu elección') : TO_REVIEW_UI.why[x.why]}</span>
        </div>
        <button className={`btn ${catId === null ? 'btn-ghost' : 'btn-secondary'} rv-ok`} data-confirm disabled={busy} aria-label={`${label}: ${name}`} onClick={() => void confirm([x])}>{label}</button>
        </div>
      </LeavingItem>
    );
  };

  return (
    <div className="to-review" data-testid="to-review-page" data-unsaved={shown.some((x) => chosen(x) !== x.tx.categoryId) ? 'page' : undefined}>
      <button className="btn-link rv-back" onClick={() => navigate('/transactions')}><ChevronLeft size={16} aria-hidden /> {TERMS.tabs.transactions}</button>
      <div className="page-head">
        <h1 ref={headRef} tabIndex={-1}>{TO_REVIEW_UI.title}</h1>
      </div>
      {/* the last row closes up first, then "All caught up" takes its place */}
      <AnimatePresence mode="wait" initial={false}>{v.count === 0 ? (
        <div key="empty" className="card empty arrive-in" data-testid="review-empty">
          <div className="ico"><ListChecks size={24} aria-hidden /></div>
          <div className="t-headline">{TO_REVIEW_UI.emptyTitle}</div>
          <div className="t-callout">{TO_REVIEW_UI.empty}</div>
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button></div>
        </div>
      ) : (
        <LeavingPart key="list"><div ref={listRef}>
          <p className="rv-intro t-callout muted">{TO_REVIEW_UI.intro}</p>
          <AnimatePresence initial={false}>{([['needs', TO_REVIEW_UI.needs, uncategorized, v.uncategorized.length], ['check', TO_REVIEW_UI.check, suggested, v.suggested.length]] as const).map(([key, title, items, total]) => items.length > 0 && (
            <LeavingPart key={key} labelledBy={`h-rv-${key}`} testId={`review-${key}`} className="rv-sec">
              <div className="g11-title"><h2 id={`h-rv-${key}`}>{title}</h2>
                {key === 'check' && ready.length > 1
                  ? <button className="btn btn-secondary btn-sm" disabled={busy} data-testid="review-confirm-all" onClick={() => void confirm(ready)}><CheckCheck size={16} aria-hidden /> {ready.length === total ? TO_REVIEW_UI.confirmAll(total) : TO_REVIEW_UI.confirmShown(ready.length)}</button>
                  : <span className="faint num">{total}</span>}
              </div>
              <ul className="card flush rv-list"><AnimatePresence>{items.map(row)}</AnimatePresence></ul>
            </LeavingPart>
          ))}</AnimatePresence>
          {hidden > 0 && <div className="row" style={{ justifyContent: 'center' }}><button className="btn btn-secondary btn-sm" onClick={() => setLimit(limit + TO_REVIEW_PAGE)}>{TO_REVIEW_UI.more(Math.min(TO_REVIEW_PAGE, hidden))}</button></div>}
        </div></LeavingPart>
      )}</AnimatePresence>
    </div>
  );
}
