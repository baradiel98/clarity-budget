import { router } from 'expo-router';
import { ChevronRight, ListChecks, Search, Sparkles, Upload } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Pressable, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteProblem, deleteTransaction, queryTransactions, TO_REVIEW_UI, toReviewCount, transferSettlement } from '@clarity/data';
import { balanceAsOfDate, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, historyStatus, periodTotals } from '@clarity/engine';
import { addDays, TX_PLANNED_NOT_INCLUDED, BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, endOfMonth, formatMonthYear, formatShortDate, formatWeekdayDate, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, startOfMonth, TERMS, tr } from '@clarity/shared';
import { setAddPrefill } from '../../src/state/nav';
import { useData, useRun, useSession, useStore } from '../../src/state/session';
import { Badge } from '../../src/ui/Card';
import { Input } from '../../src/ui/Field';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { CatPill } from '../../src/ui/CatPill';
import { cardShadow } from '../../src/ui/Card';
import { DemoBanner, TopActions, Wash } from '../../src/ui/Screen';
import { reportScroll } from '../../src/state/tabBar';
import { Money } from '../../src/ui/Money';
import { Segmented } from '../../src/ui/Segmented';
import { T } from '../../src/ui/Text';
import { radius, useTheme } from '../../src/ui/theme';
import { useToast } from '../../src/ui/Toast';

type Period = 'this' | 'last' | '90' | 'all';

export default function Transactions() {
  const data = useData();
  const { today } = useSession();
  const { store } = useStore();
  const run = useRun();
  const toast = useToast();
  const { c, scheme, oled } = useTheme();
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
    for (const t of rows) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m].map(([date, data]) => ({ title: date, data }));
  }, [rows]);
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
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled
        onScroll={reportScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: insets.bottom + 170 }}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 8 }}>
            <Wash />
            <DemoBanner />
            <TopActions />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <T variant="display" accessibilityRole="header" style={{ flex: 1, fontSize: 30, lineHeight: 36, fontFamily: 'Inter_700Bold', letterSpacing: -0.6 }}>{TERMS.tabs.transactions}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={tr('Clarity Capture', 'Clarity Capture')} onPress={() => router.push('/capture')} hitSlop={10}><Sparkles size={22} color={c.accent} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={TERMS.importStatement} onPress={() => router.push('/import')} hitSlop={10}><Upload size={22} color={c.accent} /></Pressable>
            </View>
            <View>
              <Input value={q} onChangeText={setQ} placeholder={tr('Search', 'Buscar')} style={{ paddingLeft: 38 }} accessibilityLabel={tr('Search transactions', 'Buscar movimientos')} />
              <View style={{ position: 'absolute', left: 12, top: 14 }} pointerEvents="none"><Search size={18} color={c.textTertiary} /></View>
            </View>
            <Segmented label={tr('Period', 'Periodo')} value={period} onChange={setPeriod} options={[{ value: 'this', label: tr('This month', 'Este mes') }, { value: 'last', label: tr('Last month', 'Mes pasado') }, { value: '90', label: tr('90 days', '90 días') }, { value: 'all', label: tr('All', 'Todos') }]} />
            {/* Phase 10L (the web's 10I summary): income and spending side by side, one split bar in proportion, the net */}
            <View testID="tx-summary" style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: 18 }, cardShadow(scheme, oled, c.border)]}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                <View><T variant="callout" color="textTertiary">{tr('Income', 'Ingresos')}</T><Money cents={totals.incomeCents} currency={cur} variant="title2" splitCents testID="tx-income" style={{ fontFamily: 'Inter_700Bold' }} /></View>
                <View style={{ alignItems: 'flex-end', marginLeft: 'auto' }}><T variant="callout" color="textTertiary">{tr('Spending', 'Gastos')}</T><Money cents={totals.spendingCents} currency={cur} variant="title2" splitCents testID="tx-spending" style={{ fontFamily: 'Inter_700Bold' }} /></View>
              </View>
              {(totals.incomeCents > 0 || totals.spendingCents > 0) && (
                <View style={{ flexDirection: 'row', height: 10, gap: 3, marginTop: 12, marginBottom: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="tx-split">
                  {totals.incomeCents > 0 && <View testID="tx-split-income" style={{ flex: totals.incomeCents, borderRadius: 5, backgroundColor: c.positive }} />}
                  {totals.spendingCents > 0 && <View testID="tx-split-spending" style={{ flex: totals.spendingCents, borderRadius: 5, backgroundColor: c.accent }} />}
                </View>
              )}
              <T variant="callout" color="textTertiary" testID="tx-net">{tr('Net', 'Neto')} <Money cents={totals.netCents} currency={cur} sign="always" variant="callout" color={totals.netCents < 0 ? 'negative' : 'positive'} style={{ fontFamily: 'Inter_700Bold' }} /></T>
            </View>
            {waiting > 0 && (
              <Pressable testID="tx-to-review" accessibilityRole="button" accessibilityLabel={`${TO_REVIEW_UI.line(waiting)}. ${TO_REVIEW_UI.sub}`} onPress={() => router.push('/to-review')}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: radius.card, padding: 16, opacity: pressed ? 0.7 : 1 }, cardShadow(scheme, oled, c.border)]}>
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
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: c.bg, paddingTop: 14, paddingBottom: 6 }}>
            <T variant="footnote" color="textSecondary" style={{ fontFamily: 'Inter_600SemiBold' }}>{section.title.slice(0, 7) !== today.slice(0, 7) && period === 'all' ? `${formatWeekdayDate(section.title)} · ${formatMonthYear(section.title).split(' ')[1]}` : formatWeekdayDate(section.title)}</T>
          </View>
        )}
        renderItem={({ item: t }) => {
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
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${cat?.name ?? ''}${histReason ? `. ${histReason}` : ''}`}
              accessibilityHint={tr('Opens the transaction. Long press to delete.', 'Abre el movimiento. Mantén presionado para eliminar.')}
              onPress={() => { setAddPrefill({ editId: t.id }); router.push('/add'); }}
              onLongPress={() => { const why = deleteProblem(data, t.id); if (why) { Alert.alert(tr('Can\'t delete this payment', 'No se puede eliminar este pago'), why); return; } Alert.alert(tr('Delete this transaction?', '¿Eliminar este movimiento?'), title, [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: tr('Delete', 'Eliminar'), style: 'destructive', onPress: async () => { const r = await run((ctx) => deleteTransaction(ctx, t.id), { undoLabel: tr('Delete', 'Eliminar') }); if (r.ok) toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: () => void store.undo() } }); else toast({ message: tr(`Nothing was deleted: ${r.errors.map((e) => e.message).join(' ')}`, `No se eliminó nada: ${r.errors.map((e) => e.message).join(' ')}`) }); } }]); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, backgroundColor: c.surface, paddingHorizontal: 14, borderRadius: 16, marginBottom: 6, opacity: pressed ? 0.7 : 1 })}
            >
              <CatCircle icon={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} inflow={t.amountCents > 0 && t.kind !== 'transfer'} color={t.amountCents <= 0 && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined} />
              <View style={{ flex: 1, gap: 2 }}>
                <T numberOfLines={1} style={{ fontFamily: 'Inter_500Medium' }}>{title}</T>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <CatPill small label={t.splits?.length ? tr('Split', 'Dividido') : t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : cat?.name ?? tr('Uncategorized', 'Sin categoría')} color={!t.splits?.length && t.kind !== 'transfer' && t.amountCents < 0 && t.categoryId ? colors.get(t.categoryId) : undefined} />
                  <T variant="caption" color="textTertiary">{accts.get(t.accountId)?.name}</T>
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
    </View>
  );
}
