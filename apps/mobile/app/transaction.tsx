import * as Haptics from 'expo-haptics';
import { Redirect, router } from 'expo-router';
import { AlertTriangle, NotebookPen, Pencil, Trash2, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { barStyleOf, budgetRowPct, buildBudgetView, deleteProblem, deleteTransaction, linkedOccurrenceState, merchantHistory } from '@clarity/data';
import { formatCents, formatMonthYear, formatShortDate, formatWeekdayDate, LINK_INVALID, LINK_ITEM_MISSING, LINK_OCCURRENCE_MISSING, LINKED_TO_OCCURRENCE, monthNameLong, tr, type ISODate, type Transaction, type WorkspaceData } from '@clarity/shared';
import { fitAmount, useLargeText } from '../src/features/EntryStep';
import { useUndo } from '../src/state/changes';
import { deletingTx, readTx, setAddPrefill, takeTx } from '../src/state/nav';
import { useData, useRun, useSession } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { useBox } from '../src/ui/Card';
import { CatCircle, useCategoryColors } from '../src/ui/CatCircle';
import { Glass } from '../src/ui/Glass';
import { Liquid } from '../src/ui/Liquid';
import { MerchantHistory } from '../src/ui/MerchantHistory';
import { Money } from '../src/ui/Money';
import { Ground } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { FONT, useTheme } from '../src/ui/theme';
import { useToast } from '../src/ui/Toast';
import { describeTx, TxBadges, txColorId, txHistoryOnly, type TxLook } from '../src/ui/txView';
import { FoldArrow, Unfold } from '../src/ui/Unfold';

/** "October"; another year is named: "October 2025". */
const monthOf = (month: string, today: ISODate) => (month.slice(0, 4) === today.slice(0, 4) ? monthNameLong(Number(month.slice(5))) : formatMonthYear(`${month}-01`));

/**
 * Phase 51 (the website's Phase 47, features/TransactionPage.tsx): a tap on a transaction opens this page, to read first:
 * the amount, what is left in that budget and what was spent there before. Edit is on it (the same form as before), with
 * Notes and Delete. It calculates nothing of its own: the budget is Budget's (`buildBudgetView`), the history is
 * `merchantHistory`. No Split button: this app's form cannot change a split yet.
 */
export default function TransactionScreen() {
  const [id] = useState(readTx);
  useEffect(() => { takeTx(); }, []);
  return id ? <Page id={id} /> : <Redirect href="/" />;
}

function Page({ id }: { id: string }) {
  const live = useData();
  const [last, setLast] = useState<WorkspaceData | null>(null); // while it is deleted from here and slides away
  const data = last ?? live;
  const { today } = useSession();
  const run = useRun(), undoLast = useUndo(), toast = useToast();
  const { c, scheme, solid } = useTheme();
  const box = useBox(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const colors = useCategoryColors(data.categories);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const look = useMemo<TxLook>(() => ({ data, today, accounts: new Map(data.accounts.map((a) => [a.id, a])), categories: new Map(data.categories.map((x) => [x.id, x])) }), [data, today]);
  const t = data.transactions.find((x) => x.id === id);
  // on iPhone this is a sheet, already below the phone's own bar; on Android it fills the screen
  const top = Platform.OS === 'android' ? insets.top + 8 : 14;

  if (!t) {
    if (deletingTx.id === id) return <Ground>{null}</Ground>; // deleted in its form: both are closing
    return (
      <Ground>
        <View style={{ padding: 20, paddingTop: top + 6, gap: 16 }}>
          <T variant="title2" accessibilityRole="header">{tr('Transaction', 'Movimiento')}</T>
          <T accessibilityRole="alert" testID="tx-gone">{tr('This transaction was deleted somewhere else.', 'Este movimiento se eliminó en otro lugar.')}</T>
          <Button title={tr('Close', 'Cerrar')} onPress={() => router.back()} />
        </View>
      </Ground>
    );
  }

  const { acct, other, icon, name, catName, inflow } = describeTx(look, t);
  const cur = acct?.currency ?? data.settings.baseCurrency;
  const date = `${formatWeekdayDate(t.date)}${t.date.slice(0, 4) === today.slice(0, 4) ? '' : tr(`, ${t.date.slice(0, 4)}`, ` de ${t.date.slice(0, 4)}`)}`;
  const plain = t.kind !== 'transfer' && t.kind !== 'adjustment', colorId = txColorId(t);
  const own = inflow ? c.positive : colorId ? colors.get(colorId) : undefined;
  const hist = txHistoryOnly(look, t), link = linkedOccurrenceState(data, t.id, today), due = link && formatShortDate(link.ref.originalDate);
  const raw = t.provenance.source === 'import' ? t.provenance.rawDescription?.trim() : undefined;
  const size = fitAmount(formatCents(t.amountCents, cur, { sign: 'always' }), Math.min(width, 520) - 40, 54);

  const edit = (start?: 'notes') => { setAddPrefill({ editId: t.id, fromPage: true, ...(start ? { start } : {}) }); router.push('/add'); };
  const fail = (m: string) => { setError(m); AccessibilityInfo.announceForAccessibility(m); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); };
  const remove = async () => {
    setBusy(true);
    setLast(live);
    const r = await run((ctx) => deleteTransaction(ctx, t.id), { undoLabel: tr('Delete', 'Eliminar') });
    if (!r.ok) { setLast(null); setBusy(false); return fail(r.errors.map((e) => e.message).join(' ')); }
    toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    router.back();
  };
  const askRemove = () => {
    const why = deleteProblem(data, t.id); // e.g. a card payment with returns
    if (why) return fail(why);
    Alert.alert(tr('Delete this transaction?', '¿Eliminar este movimiento?'), name, [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: tr('Delete', 'Eliminar'), style: 'destructive', onPress: () => void remove() }]);
  };

  const facts: [string, string][] = [
    ...(plain && !t.splits?.length ? [[tr('Category', 'Categoría'), catName] as [string, string]] : []),
    ...(t.splits ?? []).map((s): [string, string] => [look.categories.get(s.categoryId)?.name ?? '', formatCents(s.amountCents, cur, { sign: 'always' })]),
    ...(t.kind === 'transfer' && other
      ? [[tr('From account', 'Desde la cuenta'), (t.amountCents < 0 ? acct : look.accounts.get(other.accountId))?.name ?? ''], [tr('To account', 'A la cuenta'), (t.amountCents < 0 ? look.accounts.get(other.accountId) : acct)?.name ?? '']] as [string, string][]
      : [[tr('Account', 'Cuenta'), acct?.name ?? ''] as [string, string]]),
    ...(t.adjustmentReason ? [[tr('Reason', 'Motivo'), t.adjustmentReason] as [string, string]] : []),
    ...(raw && raw.toLowerCase() !== t.merchant.trim().toLowerCase() ? [[tr('On the statement', 'En el estado de cuenta'), raw] as [string, string]] : []),
  ];
  const more = [
    link && (link.state === 'ok' ? LINKED_TO_OCCURRENCE(link.name ?? '', due!) : link.state === 'item_missing' ? LINK_ITEM_MISSING : link.state === 'occurrence_missing' ? LINK_OCCURRENCE_MISSING(link.name ?? '', due!) : LINK_INVALID(link.name ?? '', due!)),
    hist?.reason,
    t.date > today && tr(`Dated in the future: it counts toward your balance on ${formatShortDate(t.date)}.`, `Con fecha futura: contará en tu saldo el ${formatShortDate(t.date)}.`),
    t.kind === 'adjustment' && tr('Balance adjustments can’t be edited. Delete it, or use Update balance again in Settings.', 'Los ajustes de saldo no se pueden editar. Elimínalo o vuelve a usar Actualizar saldo en Ajustes.'),
  ].filter((x): x is string => !!x);

  return (
    <Ground testID="tx-page" stars={false}>
      {!solid && (
        <Svg width="100%" height={420} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
          <Defs><RadialGradient id="txTint" cx="50%" cy="0%" rx="95%" ry="100%"><Stop offset="0" stopColor={own ?? c.accent} stopOpacity={0.34} /><Stop offset="1" stopColor={own ?? c.accent} stopOpacity={0} /></RadialGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#txTint)" />
        </Svg>
      )}
      {/* first, so a screen reader meets the way out first */}
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Close', 'Cerrar')} testID="tx-close" onPress={() => router.back()}
        style={({ pressed }) => ({ position: 'absolute', zIndex: 2, top, right: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: scheme === 'dark' ? '#2A2844' : '#FFFFFF', borderWidth: 1, borderColor: c.border, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
        <X size={20} color={c.text} />
      </Pressable>
      <ScrollView contentContainerStyle={{ paddingTop: top + 20, paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 16) + 92, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', gap: 4, marginBottom: 8 }}>
          <CatCircle icon={icon} color={own} size={76} />
          <T accessibilityRole="header" style={{ marginTop: 8, fontSize: 21, lineHeight: 27, letterSpacing: -0.4, textAlign: 'center', fontFamily: FONT.bold }}>{name}</T>
          <Money testID="tx-amount" cents={t.amountCents} currency={cur} sign="always" color={inflow ? 'positive' : 'text'} maxFontSizeMultiplier={1} numberOfLines={1} style={{ fontSize: size, lineHeight: Math.round(size * 1.14), letterSpacing: size * -0.045, fontFamily: FONT.bold }} />
          <T color="textSecondary" style={{ fontSize: 15, lineHeight: 21 }}>{date}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}><TxBadges look={look} t={t} full /></View>
        </View>

        <View style={box}>
          {facts.map(([k, v], i) => <Fact key={i} name={k} value={v} first={i === 0} />)}
          <Before data={data} t={t} today={today} />
        </View>

        <Budgets data={data} t={t} currency={cur} today={today} />

        {!!t.notes && (
          <View testID="tx-notes" style={[box, { paddingHorizontal: 18, paddingVertical: 13, gap: 2 }]}>
            <T color="textSecondary" accessibilityRole="header" style={{ fontSize: 15, lineHeight: 21 }}>{tr('Notes', 'Notas')}</T>
            <T style={{ fontSize: 16, lineHeight: 23 }}>{t.notes}</T>
          </View>
        )}
        {more.length > 0 && <View testID="tx-more" style={{ paddingHorizontal: 18, gap: 8 }}>{more.map((x) => <T key={x} color="textSecondary" style={{ fontSize: 15, lineHeight: 22 }}>{x}</T>)}</View>}
        {!!error && <T color="negative" accessibilityRole="alert" testID="tx-error" style={{ paddingHorizontal: 18, fontSize: 15, lineHeight: 21 }}>{error}</T>}
      </ScrollView>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 16), alignItems: 'center' }}>
        <View style={{ maxWidth: '100%', borderRadius: 34, boxShadow: '0px 14px 34px -14px rgba(0, 0, 0, 0.45)' }}>
          <Glass clear={barStyleOf(data.settings) === 'clear'} testID="tx-actions" style={{ borderRadius: 34, flexDirection: 'row', gap: 2, padding: 4 }}>
            {t.kind !== 'adjustment' && <Act main icon={Pencil} label={tr('Edit', 'Editar')} onPress={() => edit()} />}
            {plain && <Act icon={NotebookPen} label={tr('Notes', 'Notas')} onPress={() => edit('notes')} />}
            <Act icon={Trash2} label={tr('Delete', 'Eliminar')} disabled={busy} onPress={askRemove} />
          </Glass>
        </View>
      </View>
    </Ground>
  );
}

function Act({ icon: Icon, label, onPress, main, disabled }: { icon: LucideIcon; label: string; onPress: () => void; main?: boolean; disabled?: boolean }) {
  const { c, cta, ctaText } = useTheme(), ink = main ? ctaText : c.text;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      style={({ pressed }) => ({ flexShrink: 1, minHeight: 56, minWidth: 66, borderRadius: 30, paddingHorizontal: main ? 24 : 12, alignItems: 'center', justifyContent: 'center', flexDirection: main ? 'row' : 'column', gap: main ? 8 : 2, backgroundColor: main ? cta : 'transparent', opacity: disabled ? 0.5 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <Icon size={main ? 18 : 20} color={ink} />
      <T maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color: ink, fontFamily: FONT.semibold, ...(main ? { fontSize: 16, lineHeight: 21 } : { fontSize: 13, lineHeight: 17 }) }}>{label}</T>
    </Pressable>
  );
}

function Fact({ name, value, first }: { name: string; value: ReactNode; first: boolean }) {
  const { c } = useTheme(), large = useLargeText();
  return (
    <View accessible style={{ flexDirection: large ? 'column' : 'row', justifyContent: 'space-between', gap: large ? 0 : 16, paddingHorizontal: 18, paddingVertical: 13, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <T color="textSecondary" style={{ flexShrink: 0, ...(large ? {} : { maxWidth: '55%' }), fontSize: 16, lineHeight: 22 }}>{name}</T>
      <T num style={{ ...(large ? {} : { flex: 1, textAlign: 'right' }), fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }}>{value}</T>
    </View>
  );
}

/** "Here in October −$144.15", opening the history by month. Left out when this is the only one recorded. */
function Before({ data, t, today }: { data: WorkspaceData; t: Transaction; today: ISODate }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const h = useMemo(() => merchantHistory(data, t.id, today), [data, t.id, today]);
  const own = t.date.slice(0, 7), at = h?.months.find((x) => x.month === own);
  // alone in its month, that month's total is this amount again: the last month before it says more
  const m = at && at.rows.length > 1 ? at : h?.months.find((x) => x.month < own) ?? h?.months.find((x) => x.month !== own);
  if (!h || !m) return null;
  const when = monthOf(m.month, today);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.border }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} testID="tx-before" onPress={() => setOpen((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 18, paddingVertical: 12 }}>
        <T color="textSecondary" style={{ flex: 1, fontSize: 16, lineHeight: 22 }}>{t.kind === 'income' ? tr(`Received in ${when}`, `Recibido en ${when}`) : tr(`Here in ${when}`, `Aquí en ${when}`)}</T>
        <Money cents={m.totalCents} currency={h.currency} sign="always" style={{ fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }} />
        <FoldArrow open={open} color={c.textSecondary} />
      </Pressable>
      <Unfold open={open}>{() => <MerchantHistory data={data} txId={t.id} today={today} plain />}</Unfold>
    </View>
  );
}

/** What is left in the budget of its category (of each, when it is split), as on Budget and in the same colour. */
function Budgets({ data, t, currency, today }: { data: WorkspaceData; t: Transaction; currency: string; today: ISODate }) {
  const { liquid, liquidOver, c } = useTheme(), box = useBox();
  const month = t.date.slice(0, 7);
  const view = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  if ((t.kind !== 'expense' && t.kind !== 'refund') || currency !== data.settings.baseCurrency) return null; // budgets are in the base currency
  const rows = view.groups.flatMap(([, r]) => r).filter((r) => r.budgetCents !== null);
  const mine = new Set(t.splits?.length ? t.splits.map((s) => s.categoryId) : [t.categoryId]);
  const when = month === today.slice(0, 7) ? tr('this month', 'este mes') : tr(`in ${monthOf(month, today)}`, `en ${monthOf(month, today)}`);
  const big = { fontSize: 26, lineHeight: 32, letterSpacing: -0.5, fontFamily: FONT.bold } as const, words = { fontSize: 16, lineHeight: 22 } as const;
  return rows.map((r, i) => mine.has(r.categoryId) && (
    <View key={r.categoryId} accessible testID="tx-budget" style={[box, { overflow: 'hidden', minHeight: 104, justifyContent: 'flex-end', paddingHorizontal: 18, paddingVertical: 14 }]}>
      <Liquid index={0} pct={budgetRowPct(r)} color={r.over ? liquidOver : liquid[i % liquid.length]!} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6 }}>
        {r.over && <View style={{ alignSelf: 'center' }}><AlertTriangle size={18} color={c.text} /></View>}
        {r.over && <T style={words}>{tr('Over by', 'Excedido por')}</T>}
        <Money cents={r.over ? -(r.remainingCents ?? 0) : r.remainingCents ?? 0} currency={currency} style={big} />
        <T style={words}>{r.over ? tr(`in ${r.name}`, `en ${r.name}`) : tr(`left for ${r.name}`, `restantes para ${r.name}`)}</T>
      </View>
      <T num style={words}>{tr(`of ${formatCents(r.budgetCents!, currency)} ${when}`, `de ${formatCents(r.budgetCents!, currency)} ${when}`)}</T>
    </View>
  ));
}
