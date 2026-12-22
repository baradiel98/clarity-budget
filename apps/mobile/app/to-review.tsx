import { router } from 'expo-router';
import { ListChecks } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { buildToReview, confirmCategories, TO_REVIEW_PAGE, TO_REVIEW_UI, type ToReviewItem } from '@clarity/data';
import { formatShortDate, TERMS, tr } from '@clarity/shared';
import { useLeaveGuard } from '../src/ui/useLeaveGuard';
import { useUndo } from '../src/state/changes';
import { useData, useRun } from '../src/state/session';
import { Button, LinkButton } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { CatCircle, useCategoryColors } from '../src/ui/CatCircle';
import { CatPill } from '../src/ui/CatPill';
import { Chip } from '../src/ui/Chip';
import { Group } from '../src/ui/Group';
import { Money } from '../src/ui/Money';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { space, useTheme } from '../src/ui/theme';
import { FoldArrow, LeavingRows, Unfold } from '../src/ui/Unfold';
import { useToast } from '../src/ui/Toast';

/**
 * Phase 22, as on the web: imported transactions whose category still waits for the user (packages/data toReview.ts).
 * Tapping the category opens the choices; picking one only prepares it, Confirm saves it.
 */
export default function ToReview() {
  const data = useData();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const { c } = useTheme();
  const colors = useCategoryColors(data.categories);
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(TO_REVIEW_PAGE);
  const [busy, setBusy] = useState(false);
  const v = useMemo(() => buildToReview(data), [data]);
  const cats = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const accounts = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const chosen = (x: ToReviewItem) => (x.tx.id in draft ? draft[x.tx.id]! : x.tx.categoryId);

  const uncategorized = v.uncategorized.slice(0, limit);
  const suggested = v.suggested.slice(0, Math.max(0, limit - uncategorized.length));
  const shown = [...uncategorized, ...suggested];
  const ready = suggested.filter((x) => chosen(x) !== null); // "Confirm all": the suggested rows on screen, never one without a category
  const hidden = v.count - shown.length;
  useLeaveGuard(shown.some((x) => chosen(x) !== x.tx.categoryId));

  const confirm = async (items: ToReviewItem[]) => {
    if (busy) return;
    setBusy(true);
    const r = await run((ctx) => confirmCategories(ctx, items.map((x) => ({ id: x.tx.id, categoryId: chosen(x) }))), { undoLabel: TO_REVIEW_UI.undo });
    setBusy(false);
    if (!r.ok) { toast({ message: r.errors.map((e) => e.message).join(' ') }); return; }
    setOpen(null);
    const one = items.length === 1 ? items[0]! : null;
    toast({
      message: one ? TO_REVIEW_UI.confirmedOne(one.tx.merchant, cats.get(chosen(one) ?? '')?.name ?? tr('Uncategorized', 'Sin categoría')) : TO_REVIEW_UI.confirmed(items.length),
      action: { label: tr('Undo', 'Deshacer'), run: undoLast() },
    });
  };

  const row = (x: ToReviewItem, i: number) => {
    const { tx } = x;
    const catId = chosen(x);
    const name = tx.merchant;
    const cat = catId ? cats.get(catId) : undefined;
    const catName = cat?.name ?? tr('Uncategorized', 'Sin categoría');
    const color = tx.kind !== 'income' && catId ? colors.get(catId) : undefined;
    const raw = tx.provenance.rawDescription;
    const isOpen = open === tx.id;
    const label = catId === null ? TO_REVIEW_UI.leave : TO_REVIEW_UI.confirm;
    const why = tx.id in draft && draft[tx.id] !== tx.categoryId ? tr('Your choice', 'Tu elección') : TO_REVIEW_UI.why[x.why];
    return (
      <View key={tx.id} testID="review-row" style={{ padding: 16, gap: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <CatCircle icon={cat?.icon} color={color} inflow={tx.amountCents > 0} />
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: 'Inter_600SemiBold' }}>{name}</T>
            <T variant="footnote" color="textSecondary">{formatShortDate(tx.date)} · {accounts.get(tx.accountId)?.name}</T>
            {raw && raw.trim().toLowerCase() !== name.trim().toLowerCase() ? <T variant="footnote" color="textSecondary">{raw}</T> : null}
          </View>
          <Money cents={tx.amountCents} currency={accounts.get(tx.accountId)?.currency ?? data.settings.baseCurrency} sign="always" color={tx.amountCents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <Pressable testID="review-category" accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={tr(`Category for ${name}: ${catName}. ${why}`, `Categoría de ${name}: ${catName}. ${why}`)}
            accessibilityHint={tr('Shows the categories to choose from', 'Muestra las categorías para elegir')} onPress={() => setOpen(isOpen ? null : tx.id)}
            style={({ pressed }) => ({ flexGrow: 1, flexShrink: 1, minHeight: 44, justifyContent: 'center', gap: 2, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CatPill label={catName} color={color} />
              <FoldArrow open={isOpen} color={c.iconMuted} size={16} />
            </View>
            <T variant="footnote" color="textSecondary">{why}</T>
          </Pressable>
          <Button small title={label} kind={catId === null ? 'ghost' : 'secondary'} disabled={busy} accessibilityLabel={`${label}: ${name}`} onPress={() => void confirm([x])} style={{ minHeight: 44 }} />
        </View>
        <Unfold open={isOpen} gap={10}>{() => (
          <View testID="review-choices" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.categories.filter((k) => (!k.archived && k.kind === (tx.kind === 'income' ? 'income' : 'expense')) || k.id === catId).map((k) => (
              <Chip key={k.id} label={k.name} on={k.id === catId} onPress={() => { setDraft((d) => ({ ...d, [tx.id]: k.id })); setOpen(null); }} />
            ))}
            <Chip label={tr('Uncategorized', 'Sin categoría')} on={catId === null} onPress={() => { setDraft((d) => ({ ...d, [tx.id]: null })); setOpen(null); }} />
          </View>
        )}</Unfold>
      </View>
    );
  };

  const parts = [
    ...(v.count > 0 ? [{ key: 'intro', node: <T color="textSecondary">{TO_REVIEW_UI.intro}</T> }] : []),
    ...(uncategorized.length > 0 ? [{ key: 'needs', node: <Group testID="review-needs" title={TO_REVIEW_UI.needs} right={<T variant="footnote" color="textSecondary">{v.uncategorized.length}</T>}><LeavingRows rows={uncategorized.map((x, i) => ({ key: x.tx.id, node: row(x, i) }))} /></Group> }] : []),
    ...(suggested.length > 0 ? [{ key: 'check', node: <Group testID="review-check" title={TO_REVIEW_UI.check} right={ready.length > 1
      ? <LinkButton testID="review-confirm-all" title={ready.length === v.suggested.length ? TO_REVIEW_UI.confirmAll(ready.length) : TO_REVIEW_UI.confirmShown(ready.length)} onPress={() => void confirm(ready)} />
      : <T variant="footnote" color="textSecondary">{v.suggested.length}</T>}><LeavingRows rows={suggested.map((x, i) => ({ key: x.tx.id, node: row(x, i) }))} /></Group> }] : []),
  ];

  return (
    <SubScreen title={TO_REVIEW_UI.title} backLabel={null}>
      {/* a group closes with its last row in it; "All caught up" comes once the last one is shut */}
      <LeavingRows gap={space.xl} rows={parts} empty={
        <Card>
          <View testID="review-empty" style={{ alignItems: 'center', gap: 8, paddingVertical: 20 }}>
            <ListChecks size={28} color={c.iconMuted} />
            <T variant="headline">{TO_REVIEW_UI.emptyTitle}</T>
            <T color="textSecondary" style={{ textAlign: 'center' }}>{TO_REVIEW_UI.empty}</T>
            <Button small kind="secondary" title={TERMS.importStatement} onPress={() => router.push('/import')} style={{ marginTop: 6 }} />
          </View>
        </Card>
      } />
      {hidden > 0 && <Button kind="secondary" small title={TO_REVIEW_UI.more(Math.min(TO_REVIEW_PAGE, hidden))} onPress={() => setLimit(limit + TO_REVIEW_PAGE)} />}
    </SubScreen>
  );
}
