import { router } from 'expo-router';
import { ChevronRight, ListChecks, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Pressable, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barStyleOf, deleteProblem, deleteTransaction, queryTransactions, TO_REVIEW_UI, toReviewCount, transferSettlement } from '@clarity/data';
import { balanceAsOfDate, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, historyStatus, periodTotals } from '@clarity/engine';
import { addDays, TX_PLANNED_NOT_INCLUDED, BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, endOfMonth, formatMonthYear, formatShortDate, formatWeekdayDate, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, startOfMonth, TERMS, tr } from '@clarity/shared';
import { setAddPrefill } from '../../src/state/nav';
import { useUndo } from '../../src/state/changes';
import { useData, useRun, useSession } from '../../src/state/session';
import { Badge, SectionTitle, useBox } from '../../src/ui/Card';
import { Input } from '../../src/ui/Field';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { DemoBanner, TopActions } from '../../src/ui/Screen';
import { reportScroll } from '../../src/state/tabBar';
import { Money } from '../../src/ui/Money';
import { Segmented } from '../../src/ui/Segmented';
import { Glow } from '../../src/ui/Glow';
import { Ground } from '../../src/ui/Sky';
import { T } from '../../src/ui/Text';
import { useTheme } from '../../src/ui/theme';
import { useToast } from '../../src/ui/Toast';

type Period = 'this' | 'last' | '90' | 'all';

export default function Transactions() {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const { c } = useTheme();
  const box = useBox();
  const colors = useCategoryColors(data.categories);
  const insets = useSafeAreaInsets();
  const cur = data.settings.baseCurrency;
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState<Period>('this');
  const range = period === 'this' ? [startOfMonth(today), endOfMonth(today)] : period === 'last' ? [startOfMonth(addDays(startOfMonth(today), -1)), endOfMonth(addDays(startOfMonth(today), -1))] : period === '90' ? [addDays(today, -89), today] : ['0000-01-01', '9999-12-31'];
  const cats = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const accts = useMemo(() => new Map(data.accounts.map((x) => [x.id, x])), [data.accounts]);
  // Phase 7A: the shared search (packages/data `queryTransactions`): payee, notes and category name; newest first.
  const rows = useMemo(() => queryTransactions(data.transactions, cats, { from: range[0]!, to: range[1]!, text: q }), [data.transactions, range[0], range[1], q, cats]); // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => {
    const m = new Map<string, typeof rows>();
    // Phase 23: each row carries its own day; a period of several months is split by month
    const several = period === '90' || period === 'all';
    for (const t of rows) { const k = several ? formatMonthYear(t.date) : ''; m.set(k, [...(m.get(k) ?? []), t]); }
    return [...m].map(([title, data]) => ({ title: title.charAt(0).toUpperCase() + title.slice(1), data }));
  }, [rows, period]);
  const inHeader = barStyleOf(data.settings) === 'classic';
  const name = period === '90' ? tr('Last 90 days', 'Últimos 90 días') : period === 'all' ? tr('All time', 'Todo el tiempo') : formatMonthYear(range[0]!);
  const periodName = name.charAt(0).toUpperCase() + name.slice(1);
  // Phase 8A: the totals add up the base currency's accounts only; rows in another currency stay listed (each in its own
  // account's currency) and are named under the totals, never added or converted.
  const baseIds = useMemo(() => currencyAccountIds(data.accounts, cur), [data.accounts, cur]);
  // Phase 9A (audit M1): like the web, the totals count recorded rows only (dated today or earlier); planned rows dated
  // after today stay listed and are named under the totals, never added as income or spending
  const plannedCount = rows.filter((t) => t.date > today).length; // as the web's "N planned not included"
  const totals = periodTotals(rows.filter((t) => t.date <= today), '0000-01-01', '9999-12-31', baseIds);
  const waiting = useMemo(() => toReviewCount(data), [data]); // Phase 22: imported, category not confirmed yet (all dates)
  const currencyNote = useMemo(() => excludedCurrencyNote(excludedCurrencyAccounts(data.accounts, rows, cur, '0000-01-01', '9999-12-31', 'income_spending'), cur), [data.accounts, rows, cur]);

  return (
    <Ground>
      <TopActions title={TERMS.tabs.transactions} />
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled
        onScroll={reportScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16, paddingBottom: insets.bottom + 100 }}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 8 }}>
            <DemoBanner />
            {!inHeader && <T variant="display" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold', letterSpacing: -0.48 }}>{TERMS.tabs.transactions}</T>}
            <View>
              <Input value={q} onChangeText={setQ} placeholder={tr('Search', 'Buscar')} style={{ paddingLeft: 40, borderRadius: 14, borderColor: c.border }} accessibilityLabel={tr('Search transactions', 'Buscar movimientos')} />
              <View style={{ position: 'absolute', left: 13, top: 15 }} pointerEvents="none"><Search size={18} color={c.textTertiary} /></View>
            </View>
            <Segmented label={tr('Period', 'Periodo')} value={period} onChange={setPeriod} options={[{ value: 'this', label: tr('This month', 'Este mes') }, { value: 'last', label: tr('Last month', 'Mes pasado') }, { value: '90', label: tr('90 days', '90 días') }, { value: 'all', label: tr('All', 'Todos') }]} />
            {/* Phase 23 (the web's month line): the period and its net, then what came in and went out */}
            <View testID="tx-summary" style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                <SectionTitle>{periodName}</SectionTitle>
                <Money cents={totals.netCents} currency={cur} sign="always" testID="tx-net" style={{ fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 24 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <T variant="footnote" color="textSecondary" style={{ flex: 1 }}><Money cents={totals.incomeCents} currency={cur} variant="footnote" color="textSecondary" testID="tx-income" /> {tr('income', 'de ingresos')}, <Money cents={totals.spendingCents} currency={cur} variant="footnote" color="textSecondary" testID="tx-spending" /> {tr('spending', 'de gastos')}</T>
                <T variant="footnote" color="textSecondary">{tr('net', 'neto')}</T>
              </View>
            </View>
            {waiting > 0 && (
              <Pressable testID="tx-to-review" accessibilityRole="button" accessibilityLabel={`${TO_REVIEW_UI.line(waiting)}. ${TO_REVIEW_UI.sub}`} onPress={() => router.push('/to-review')}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}>
                <ListChecks size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: 'Inter_600SemiBold' }}>{TO_REVIEW_UI.line(waiting)}</T>
                  <T variant="footnote" color="textSecondary">{TO_REVIEW_UI.sub}</T>
                </View>
                <ChevronRight size={18} color={c.iconMuted} />
              </Pressable>
            )}
            {plannedCount > 0 ? <T variant="footnote" color="textSecondary" testID="tx-planned-note">{TX_PLANNED_NOT_INCLUDED(plannedCount)}</T> : null}
            {currencyNote ? <T variant="footnote" color="textSecondary" testID="tx-currency-note">{currencyNote}</T> : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 40 }}>
            <T variant="headline">{data.transactions.length ? tr('Nothing in this period', 'Nada en este periodo') : tr('No transactions yet', 'Aún no hay movimientos')}</T>
            <T color="textSecondary" style={{ textAlign: 'center' }}>{data.transactions.length ? tr('Try a different period or search.', 'Prueba otro periodo u otra búsqueda.') : tr('Tap + to add a purchase, or import a statement.', 'Toca + para agregar una compra o importa un estado de cuenta.')}</T>
          </View>
        }
        renderSectionHeader={({ section }) => (section.title ? (
          // Phase 27: the day stays readable over the rows that scroll under it, without a slab across the sky
          <View style={{ paddingTop: 12, paddingBottom: 6, alignItems: 'flex-start' }}><View testID="tx-day" style={{ backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4 }}><SectionTitle>{section.title}</SectionTitle></View></View>
        ) : null)}
        renderItem={({ item: t, index, section }) => {
          const last = index === section.data.length - 1;
          const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
          // Phase 4A.5.8 (D7): kept for history but not added to the balance again, with the reason
          const acc = accts.get(t.accountId);
          const hist = acc ? historyStatus(acc, t, balanceAsOfDate(acc, data.transactions)) : null;
          const histReason = hist ? (hist.kind === 'included' ? HISTORY_ONLY_REASON(formatShortDate(hist.asOf)) : BEFORE_OPENING_REASON(formatShortDate(hist.asOf))) : '';
          // Phase 4A.5.14: where a transfer leg is in its settlement ("Sent · awaiting deposit"), never "posted" for both sides
          const settle = transferSettlement(t, data.transactions, data.accounts);
          const other = t.transferGroupId ? data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id) : undefined;
          const title = t.kind === 'transfer' ? `${t.amountCents < 0 ? tr('To', 'A') : tr('From', 'De')} ${other ? accts.get(other.accountId)?.name ?? '' : ''}` : t.merchant || (t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción'));
          return (
            <Pressable
              testID="tx-row"
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${cat?.name ?? ''}, ${formatWeekdayDate(t.date)}, ${accts.get(t.accountId)?.name ?? ''}${histReason ? `. ${histReason}` : ''}`}
              accessibilityHint={tr('Opens the transaction. Long press to delete.', 'Abre el movimiento. Mantén presionado para eliminar.')}
              onPress={() => { setAddPrefill({ editId: t.id }); router.push('/add'); }}
              onLongPress={() => { const why = deleteProblem(data, t.id); if (why) { Alert.alert(tr('Can\'t delete this payment', 'No se puede eliminar este pago'), why); return; } Alert.alert(tr('Delete this transaction?', '¿Eliminar este movimiento?'), title, [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: tr('Delete', 'Eliminar'), style: 'destructive', onPress: async () => { const r = await run((ctx) => deleteTransaction(ctx, t.id), { undoLabel: tr('Delete', 'Eliminar') }); if (r.ok) toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); else toast({ message: tr(`Nothing was deleted: ${r.errors.map((e) => e.message).join(' ')}`, `No se eliminó nada: ${r.errors.map((e) => e.message).join(' ')}`) }); } }]); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 16, overflow: 'hidden', backgroundColor: pressed ? c.surfaceMuted : box.backgroundColor, borderColor: c.border, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderTopLeftRadius: index === 0 ? 20 : 0, borderTopRightRadius: index === 0 ? 20 : 0, borderBottomLeftRadius: last ? 20 : 0, borderBottomRightRadius: last ? 20 : 0 })}
            >
              <Glow id={t.id} />
              <CatCircle icon={t.splits?.length ? 'tag' : t.kind === 'transfer' ? 'transfer' : cat?.icon ?? 'tag'} inflow={t.amountCents > 0 && t.kind !== 'transfer'} color={t.splits?.length || t.kind === 'transfer' || !t.categoryId ? undefined : colors.get(t.categoryId)} />
              <View style={{ flex: 1, gap: 2 }}>
                <T numberOfLines={1} style={{ fontFamily: 'Inter_600SemiBold' }}>{title}</T>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <T variant="footnote" color="textSecondary" testID="tx-meta">{formatShortDate(t.date)} · {t.splits?.length ? tr('Split', 'Dividido') : t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : cat?.name ?? tr('Uncategorized', 'Sin categoría')}</T>
                  {hist && <Badge label={hist.kind === 'included' ? `${HISTORY_ONLY_BADGE} · ${formatShortDate(hist.asOf)}` : BEFORE_OPENING_BADGE} />}
                  {settle ? <Badge label={settle} tone="warn" /> : t.status === 'pending' && <Badge label={tr('Pending', 'Pendiente')} tone="warn" />}
                  {t.statementMatch && <Badge label={tr('Matched to statement', 'Coincide con el estado de cuenta')} />}
                  {t.date > today && <Badge label={tr('Planned', 'Planeado')} tone="accent" />}
                </View>
                {histReason ? <T variant="caption" color="textTertiary" testID="history-only">{histReason}</T> : null}
              </View>
              <Money cents={t.amountCents} currency={acc?.currency ?? cur} sign="always" color={t.amountCents > 0 && t.kind !== 'transfer' ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
            </Pressable>
          );
        }}
      />
    </Ground>
  );
}
