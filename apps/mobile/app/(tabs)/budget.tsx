import { AlertTriangle, ChevronLeft, ChevronRight, Wallet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BUDGET_UI, budgetPace, budgetRingSlices, budgetRowPct, buildBudgetView, buildSpendingShare, paceWords, REPORTS_UI, shiftMonth, updateCategory, type BudgetRingTab } from '@clarity/data';

const RING_TAB__ = () => ({ planned: tr('Planned', 'Planeado'), spent: tr('Spent', 'Gastado'), left: tr('Left', 'Restante') } as const);
let RING_TAB = RING_TAB__();
const RING_TITLE__ = () => ({ planned: tr('How it’s planned', 'Cómo está planeado'), spent: tr('Where it went', 'En qué se fue'), left: tr('What’s left', 'Lo que queda') } as const);
let RING_TITLE = RING_TITLE__();
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, monthNameLong, parseAmountDetailed, parseAmountInput, type Cents, tr, onLocale } from '@clarity/shared';
import { useData, useRun, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Input } from '../../src/ui/Field';
import { INK, Meter } from '../../src/ui/Meter';
import { Note } from '../../src/ui/Note';
import { Money } from '../../src/ui/Money';
import { Screen } from '../../src/ui/Screen';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { BudgetRing, SpendingRing } from '../../src/ui/Charts';
import { T } from '../../src/ui/Text';
import { FONT, useTheme } from '../../src/ui/theme';
import { AmountNote } from '../../src/ui/AmountNote';
import { PaceChart, PaceLegend } from '../../src/ui/PaceChart';

/**
 * Phase 8G: Budget on mobile. Every figure comes from the shared `buildBudgetView` (packages/data), the same one the web
 * Budget page uses: the engine's `budgetSummary` over the base currency's accounts (Phase 8A; other currencies are named
 * in a note, never added). Editing a budget uses the same command as the web (`updateCategory` with `budgetCents`).
 */
export default function BudgetScreen() {
  const data = useData();
  const { today } = useSession();
  const { c, scheme, oled } = useTheme();
  const cur = data.settings.baseCurrency;
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [editing, setEditing] = useState<string | null>(null);
  const [showIdle, setShowIdle] = useState(false);
  const v = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  const share = useMemo(() => buildSpendingShare(data, today, month), [data, today, month]); // Phase 10L: Where it went
  const [ringTab, setRingTab] = useState<BudgetRingTab>('spent');
  const ring = useMemo(() => budgetRingSlices(v, share, ringTab), [v, share, ringTab]);
  const colors = useCategoryColors(data.categories);
  const icons = useMemo(() => new Map(data.categories.map((x) => [x.id, x.icon])), [data.categories]);
  const b = v.summary;
  const mark = v.isCurrent && v.anyBudget ? v.monthPct : null;
  // Phase 13 (owner-approved combined design): this month's pace, as on Home (current month only)
  const pace = useMemo(() => (v.isCurrent ? budgetPace(data, today) : null), [v.isCurrent, data, today]);
  const words = pace ? paceWords(pace, cur) : null;
  // Phase 10L (the web's 10C/10J Budget): budgeted categories first, then spending without a budget (never hidden), then
  // the categories with neither, collapsed; "Where it went" comes after the lists (owner: budgets first)
  const all = v.groups.flatMap(([, rows]) => rows);
  const planned = (id: string) => !!v.plannedByCategory.get(id);
  const budgeted = all.filter((r) => r.budgetCents !== null);
  const unbudgeted = all.filter((r) => r.budgetCents === null && (r.spentCents !== 0 || planned(r.categoryId)));
  const idle = all.filter((r) => r.budgetCents === null && r.spentCents === 0 && !planned(r.categoryId));
  const rows = (list: BudgetRow[]) => list.map((r, i) => (
    <View key={r.categoryId}>
      {i > 0 && <View style={{ height: 1, backgroundColor: c.border, marginVertical: 8 }} />}
      <Row r={r} />
      {editing === r.categoryId && <BudgetEditor row={r} onDone={() => setEditing(null)} />}
    </View>
  ));

  return (
    <Screen title={BUDGET_UI.title}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8 }} accessibilityRole="toolbar" accessibilityLabel={tr('Month', 'Mes')}>
        <NavButton label={tr('Previous month', 'Mes anterior')} onPress={() => { setEditing(null); setMonth(shiftMonth(month, -1)); }} testID="budget-prev"><ChevronLeft size={22} color={c.accent} /></NavButton>
        <T variant="headline" accessibilityLiveRegion="polite" testID="budget-month">{formatMonthYear(v.from)}</T>
        <NavButton label={tr('Next month', 'Mes siguiente')} disabled={month >= thisMonth} onPress={() => { setEditing(null); setMonth(shiftMonth(month, 1)); }} testID="budget-next"><ChevronRight size={22} color={month >= thisMonth ? c.textTertiary : c.accent} /></NavButton>
      </View>

      {v.currencyNote && <Note testID="currency-note">{v.currencyNote}</Note>}

      {/* Phase 21 (owner references): the dark headline card. The figure, a bright meter with today, spent and budgeted
          on the left, the share spent on the right */}
      <Card style={{ backgroundColor: scheme === 'dark' ? (oled ? '#0F131B' : '#1B2130') : '#161B26', borderWidth: scheme === 'dark' ? 1 : 0, borderColor: c.border, borderRadius: 22 }} testID="budget-hero">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: INK.chip, alignItems: 'center', justifyContent: 'center' }}><Wallet size={16} color={INK.text} /></View>
          <T variant="callout" style={{ fontFamily: FONT.semibold, color: INK.muted }}>{b.remainingCents < 0 ? tr('Over budget', 'Presupuesto excedido') : tr('Left to spend', 'Queda por gastar')}</T>
        </View>
        <Money cents={Math.abs(b.remainingCents)} currency={cur} variant="hero" splitCents testID="budget-left" numberOfLines={1} adjustsFontSizeToFit style={{ color: b.remainingCents < 0 ? INK.over : INK.text, marginTop: 8 }} />
        <View style={{ marginTop: 12, marginBottom: 4 }}>
          <Meter tone="ink" pct={v.totalPct} over={b.remainingCents < 0} mark={mark} testID="budget-meter"
            label={v.anyBudget ? tr(`${v.totalPct}% of the budget spent${v.isCurrent ? `, ${v.monthPct}% of the month gone` : ''}`, `${v.totalPct}% del presupuesto gastado${v.isCurrent ? `, ${v.monthPct}% del mes transcurrido` : ''}`) : tr('No budget set', 'Sin presupuesto')} />
        </View>
        {mark !== null && <T variant="footnote" style={{ marginTop: 6, color: INK.muted }}>{BUDGET_UI.monthMark(v.monthPct)}</T>}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12, gap: 12 }}>
          <View style={{ gap: 4, flexShrink: 1 }}>
            <T variant="footnote" style={{ color: INK.muted }}><Money cents={b.spentBudgetedCents} currency={cur} variant="footnote" testID="budget-spent" style={{ fontFamily: FONT.semibold, color: INK.text }} /> {tr('spent', 'gastado')}</T>
            <T variant="footnote" style={{ color: INK.muted }}><Money cents={b.budgetedCents} currency={cur} variant="footnote" testID="budget-total" style={{ fontFamily: FONT.semibold, color: INK.text }} /> {tr('budgeted', 'presupuestado')}</T>
          </View>
          {v.anyBudget && (
            <View style={{ alignItems: 'flex-end' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <T num variant="title2" style={{ color: INK.text, fontFamily: FONT.bold }}>{v.totalPct}%</T>
              <T variant="footnote" style={{ color: INK.muted }}>{tr('of the budget spent', 'del presupuesto gastado')}</T>
            </View>
          )}
        </View>
        <View style={{ height: 1, backgroundColor: INK.rule, marginTop: 14, marginBottom: 10 }} />
        <T variant="footnote" testID="budget-status" style={{ color: INK.muted }}>{v.status}</T>
        {b.spentUnbudgetedCents > 0 && <T variant="footnote" style={{ color: INK.muted }}>{tr('Plus', 'Además,')} <Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" style={{ color: INK.muted }} /> {tr('not budgeted.', 'sin presupuesto.')}</T>}
        {/* Phase 9A (audit M1): planned transactions dated later this month are shown, never counted as spent */}
        {v.plannedCents !== 0 && <T variant="footnote" style={{ marginTop: 10, color: INK.muted }} testID="budget-planned">{BUDGET_UI.plannedTotal(formatCents(v.plannedCents, cur))} {BUDGET_UI.plannedRule}</T>}
      </Card>

      {pace && words && (
        <Card title={tr('This month’s pace', 'Ritmo de este mes')} testID="budget-pace">
          <PaceChart pace={pace} flag={words.flag} under={words.under} testID="budget-pace-chart" label={tr(`This month’s pace: ${words.line}`, `Ritmo de este mes: ${words.line}`)} />
          <PaceLegend month={formatMonthYear(today).split(' ')[0]!} lastMonth={monthNameLong(pace.lastMonthLabel.m)} />
          <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: words.under ? c.positiveSoft : c.negativeSoft }}>
            <T variant="footnote" testID="budget-pace-line" style={{ fontFamily: 'Inter_500Medium' }}>{words.line}</T>
          </View>
        </Card>
      )}

      {!v.anyBudget && <Note>{BUDGET_UI.howToMobile}</Note>}

      {budgeted.length > 0 && <Card title={tr('Budgets', 'Presupuestos')} right={<T variant="footnote" color="textTertiary">{budgeted.length}</T>} testID="budget-budgeted">{rows(budgeted)}</Card>}

      {(unbudgeted.length > 0 || idle.length > 0 || b.uncategorizedCents > 0) && (
        <Card title={BUDGET_UI.notBudgeted} right={b.spentUnbudgetedCents > 0 ? <T variant="footnote" color="textTertiary"><Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" color="textTertiary" /> {tr('spent', 'gastado')}</T> : undefined} testID="budget-unbudgeted">
          {rows(unbudgeted)}
          {b.uncategorizedCents > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: unbudgeted.length ? 12 : 0 }} testID="budget-uncategorized">
              <CatCircle icon="tag" size={34} />
              <T style={{ flex: 1 }}>{BUDGET_UI.uncategorized}</T>
              <View style={{ alignItems: 'flex-end' }}>
                <Money cents={b.uncategorizedCents} currency={cur} style={{ fontFamily: FONT.semibold }} />
                <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
              </View>
            </View>
          )}
          {idle.length > 0 && (
            <>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showIdle }} onPress={() => setShowIdle((x) => !x)} testID="budget-idle" style={{ minHeight: 44, justifyContent: 'center', marginTop: 6 }}>
                <T color="accent" style={{ fontFamily: FONT.semibold }}>{tr(`${showIdle ? 'Hide' : 'Show'} ${idle.length} categor${idle.length === 1 ? 'y' : 'ies'} with no spending`, `${showIdle ? 'Ocultar' : 'Mostrar'} ${idle.length} ${idle.length === 1 ? 'categoría' : 'categorías'} sin gastos`)}</T>
              </Pressable>
              {showIdle && rows(idle)}
            </>
          )}
        </Card>
      )}

      {(share.slices.length > 0 || v.anyBudget) && (
        <Card title={RING_TITLE[ringTab]}>
          {/* Phase 10M (EveryDollar-style): the same ring shows what was planned, spent or is left */}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border, marginBottom: 6 }}>
            {(['planned', 'spent', 'left'] as const).map((t) => (
              <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: ringTab === t }} onPress={() => setRingTab(t)} testID={`ring-tab-${t}`}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: ringTab === t ? c.accent : 'transparent' }}>
                <T variant="footnote" color={ringTab === t ? 'text' : 'textTertiary'} style={{ fontFamily: FONT.bold, letterSpacing: 0.8, textTransform: 'uppercase' }}>{RING_TAB[t]}</T>
              </Pressable>
            ))}
          </View>
          {ringTab === 'spent' ? (
            share.slices.length > 0 ? <SpendingRing share={share} colors={colors} icons={icons} currency={cur} monthName={formatMonthYear(v.from).split(' ')[0]!} /> : <T color="textSecondary">{REPORTS_UI.noSpending}</T>
          ) : ring.slices.length > 0 ? (
            <SpendingRing share={{ ...share, slices: ring.slices, purchasesCents: ring.totalCents, spendingCents: ring.totalCents, refundsCents: 0 }} colors={colors} icons={icons} currency={cur} monthName=""
              centre={ringTab === 'planned' ? tr('budgeted', 'presupuestado') : tr('left to spend', 'queda por gastar')} pctOf={ringTab === 'planned' ? tr('of the budget', 'del presupuesto') : tr('of what’s left', 'de lo que queda')}
              note={ringTab === 'planned' ? tr('Your monthly budgets. Categories without a budget aren’t included.', 'Tus presupuestos mensuales. Las categorías sin presupuesto no se incluyen.') : tr('What is left of each budget this month; an overspent budget has nothing left.', 'Lo que queda de cada presupuesto este mes; un presupuesto excedido no tiene nada restante.')} />
          ) : <T color="textSecondary">{ringTab === 'planned' ? tr('No budgets set yet.', 'Aún no hay presupuestos.') : tr('Nothing left in any budget this month.', 'No queda nada en ningún presupuesto este mes.')}</T>}
        </Card>
      )}
    </Screen>
  );

  function Row({ r }: { r: BudgetRow }) {
    const pct = budgetRowPct(r);
    const isIdle = r.budgetCents === null && r.spentCents === 0 && !planned(r.categoryId); // Phase 9A: planned-only rows stay visible
    const open = editing === r.categoryId;
    return (
      <Pressable
        testID={`budget-${r.categoryId}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={r.budgetCents === null ? tr('Sets a monthly budget', 'Establece un presupuesto mensual') : tr('Changes or removes the monthly budget', 'Cambia o quita el presupuesto mensual')}
        onPress={() => setEditing(open ? null : r.categoryId)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, opacity: pressed ? 0.7 : isIdle ? 0.6 : 1 })}
      >
        {r.budgetCents !== null ? (
          <View accessible accessibilityRole="image" accessibilityLabel={tr(`${pct}% of budget spent`, `${pct}% del presupuesto gastado`)}>
            <BudgetRing pct={pct} over={r.over} monthPct={v.isCurrent ? v.monthPct : null} color={colors.get(r.categoryId)} icon={r.icon} />
          </View>
        ) : (
          <View style={{ width: 48, alignItems: 'center' }}><CatCircle icon={r.icon} color={colors.get(r.categoryId)} size={34} /></View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontFamily: FONT.semibold }} numberOfLines={2}>{r.name}</T>
          <T variant="footnote" color="textTertiary" num>
            <Money cents={r.spentCents} currency={cur} variant="footnote" color="textTertiary" />
            {r.budgetCents !== null && <T variant="footnote" color="textTertiary"> {tr('of', 'de')} <Money cents={r.budgetCents} currency={cur} variant="footnote" color="textTertiary" /></T>}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
          {r.remainingCents === null ? (
            <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
          ) : r.over ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={13} color={c.negative} />
              <T color="negative" style={{ fontFamily: FONT.semibold }}>{tr('Over by', 'Excedido por')} <Money cents={-r.remainingCents} currency={cur} color="negative" style={{ fontFamily: FONT.semibold }} /></T>
            </View>
          ) : (
            <T style={{ fontFamily: FONT.bold }}><Money cents={r.remainingCents} currency={cur} style={{ fontFamily: FONT.bold }} /><T variant="footnote" color="textTertiary"> {tr('left', 'restante')}</T></T>
          )}
          {(v.plannedByCategory.get(r.categoryId) ?? 0) !== 0 && <T variant="footnote" color="textSecondary" testID={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(v.plannedByCategory.get(r.categoryId)!, cur))}</T>}
        </View>
      </Pressable>
    );
  }
}

/** Set, change or remove one category's monthly budget (same command and parsing as the web Budget column). */
function BudgetEditor({ row, onDone }: { row: BudgetRow; onDone: () => void }) {
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const initial = row.budgetCents === null ? '' : centsToDecimalString(row.budgetCents);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (text: string) => {
    const next: Cents | null = text.trim() === '' ? null : parseAmountInput(text.trim(), cur);
    if (text.trim() !== '' && next === null) {
      // Phase 9D: an amount that could be read two ways ("1,250") says so; anything else keeps the usual hint
      const why = parseAmountDetailed(text.trim(), cur);
      return setError(!why.ok && why.reason === 'ambiguous' ? why.message : tr('Enter an amount, like 250 or 250.00.', 'Escribe un monto, como 250 o 250.00.'));
    }
    setBusy(true);
    const r = await run((ctx) => updateCategory(ctx, row.categoryId, { budgetCents: next }), { undoLabel: tr(`Budget for ${row.name}`, `Presupuesto para ${row.name}`) });
    setBusy(false);
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not save the budget', 'No se pudo guardar el presupuesto'));
    onDone();
  };
  return (
    <View style={{ gap: 8, marginTop: 10 }} testID="budget-editor">
      <Input
        value={value}
        onChangeText={(t) => { setError(null); setValue(t.replace(/[^\d.,]/g, '')); }}
        keyboardType="decimal-pad"
        placeholder={tr('Monthly amount', 'Monto mensual')}
        accessibilityLabel={tr(`Monthly budget for ${row.name}`, `Presupuesto mensual para ${row.name}`)}
        invalid={!!error}
        autoFocus
        onSubmitEditing={() => void save(value)}
        testID="budget-input"
      />
      {error ? <T variant="footnote" color="negative" testID="budget-error">{error}</T> : <AmountNote text={value} currency={cur} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small title={tr('Save', 'Guardar')} busy={busy} onPress={() => void save(value)} testID="budget-save" style={{ minHeight: 44 }} />
        {row.budgetCents !== null && <Button small kind="secondary" title={tr('Remove budget', 'Quitar presupuesto')} onPress={() => void save('')} testID="budget-remove" style={{ minHeight: 44 }} />}
        <Button small kind="ghost" title={tr('Cancel', 'Cancelar')} onPress={onDone} style={{ minHeight: 44 }} />
      </View>
    </View>
  );
}

function NavButton({ label, onPress, disabled, children, testID }: { label: string; onPress: () => void; disabled?: boolean; children: React.ReactNode; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} testID={testID}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      {children}
    </Pressable>
  );
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  RING_TAB = RING_TAB__();
  RING_TITLE = RING_TITLE__();
});
