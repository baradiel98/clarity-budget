import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { BUDGET_UI, budgetPace, budgetRingSlices, budgetRowPct, buildBudgetView, buildSpendingShare, paceWords, REPORTS_UI, shiftMonth, updateCategory, type BudgetRingTab } from '@clarity/data';

const RING_TAB__ = () => ({ planned: tr('Planned', 'Planeado'), spent: tr('Spent', 'Gastado'), left: tr('Left', 'Restante') } as const);
let RING_TAB = RING_TAB__();
const RING_TITLE__ = () => ({ planned: tr('How it’s planned', 'Cómo está planeado'), spent: tr('Where it went', 'En qué se fue'), left: tr('What’s left', 'Lo que queda') } as const);
let RING_TITLE = RING_TITLE__();
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, monthNameLong, parseAmountDetailed, parseAmountInput, type Cents, tr, onLocale, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../../src/ui/OffNote';
import { useData, useRun, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card, SectionTitle, useBox } from '../../src/ui/Card';
import { Input } from '../../src/ui/Field';
import { CategoryIcon } from '../../src/ui/icons';
import { Liquid } from '../../src/ui/Liquid';
import { Meter } from '../../src/ui/Meter';
import { Note } from '../../src/ui/Note';
import { Money, Settle } from '../../src/ui/Money';
import { Screen } from '../../src/ui/Screen';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { SpendingRing } from '../../src/ui/Charts';
import { Press } from '../../src/ui/Press';
import { T } from '../../src/ui/Text';
import { FONT, HEADLINE, space, useTheme } from '../../src/ui/theme';
import { Arrive, Unfold } from '../../src/ui/Unfold';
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
  const { c, liquid, liquidOver } = useTheme();
  const box = useBox();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 360; // two tiles side by side: the name needs the room more than its icon
  const cur = data.settings.baseCurrency;
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [from, setFrom] = useState(0); // Phase 31 (as the web): a month comes in from the side it is on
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
      {row(r)}
      <Unfold open={editing === r.categoryId}>{() => <BudgetEditor row={r} onDone={() => setEditing(null)} />}</Unfold>
    </View>
  ));

  return (
    <Screen title={BUDGET_UI.title}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8 }} accessibilityRole="toolbar" accessibilityLabel={tr('Month', 'Mes')}>
        <NavButton label={tr('Previous month', 'Mes anterior')} onPress={() => { setEditing(null); setFrom(-18); setMonth(shiftMonth(month, -1)); }} testID="budget-prev"><ChevronLeft size={22} color={c.accent} /></NavButton>
        <T variant="headline" accessibilityLiveRegion="polite" testID="budget-month">{formatMonthYear(v.from)}</T>
        <NavButton label={tr('Next month', 'Mes siguiente')} disabled={month >= thisMonth} onPress={() => { setEditing(null); setFrom(18); setMonth(shiftMonth(month, 1)); }} testID="budget-next"><ChevronRight size={22} color={month >= thisMonth ? c.textTertiary : c.accent} /></NavButton>
      </View>
      <OffNote on={month >= thisMonth} keep testID="budget-latest" align="center">{WHY_OFF.latestMonth()}</OffNote>

      <Arrive key={month} from={from} sideways style={{ gap: space.xl }}>
      {v.currencyNote && <Note testID="currency-note">{v.currencyNote}</Note>}

      {/* Phase 23 (direction A): a plain headline on the page (the blue card is Home's alone): what is left, what was spent
          of what, and one bar with today on it */}
      <Card testID="budget-hero">
        <T style={{ fontFamily: FONT.semibold }}>{b.remainingCents < 0 ? tr('Over budget', 'Presupuesto excedido') : tr('Left to spend', 'Queda por gastar')}</T>
        <Settle on={b.remainingCents}><Money cents={Math.abs(b.remainingCents)} currency={cur} variant="hero" splitCents testID="budget-left" numberOfLines={1} adjustsFontSizeToFit color={b.remainingCents < 0 ? 'negative' : 'text'} style={HEADLINE} /></Settle>
        <T variant="callout" color="textSecondary"><Money cents={b.spentBudgetedCents} currency={cur} variant="callout" color="textSecondary" testID="budget-spent" /> {tr('spent of', 'gastados de')} <Money cents={b.budgetedCents} currency={cur} variant="callout" color="textSecondary" testID="budget-total" /></T>
        <View style={{ marginTop: 14, marginBottom: 6 }}>
          <Meter large pct={v.totalPct} over={b.remainingCents < 0} mark={mark} testID="budget-meter"
            label={v.anyBudget ? tr(`${v.totalPct}% of the budget spent${v.isCurrent ? `, ${v.monthPct}% of the month gone` : ''}`, `${v.totalPct}% del presupuesto gastado${v.isCurrent ? `, ${v.monthPct}% del mes transcurrido` : ''}`) : tr('No budget set', 'Sin presupuesto')} />
        </View>
        {mark !== null && (
          <View style={{ height: 20, marginBottom: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <T variant="caption" testID="budget-today" style={{ position: 'absolute', left: `${Math.min(92, Math.max(8, mark))}%`, width: 60, marginLeft: -30, textAlign: 'center' }}>{tr('Today', 'Hoy')}</T>
          </View>
        )}
        <T variant="footnote" testID="budget-status" color="textSecondary">{v.status}</T>
        {b.spentUnbudgetedCents > 0 && <T variant="footnote" color="textSecondary">{tr('Plus', 'Además,')} <Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" color="textSecondary" /> {tr('not budgeted.', 'sin presupuesto.')}</T>}
        {/* Phase 9A (audit M1): planned transactions dated later this month are shown, never counted as spent */}
        {v.plannedCents !== 0 && <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }} testID="budget-planned">{BUDGET_UI.plannedTotal(formatCents(v.plannedCents, cur))} {BUDGET_UI.plannedRule}</T>}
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

      {budgeted.length > 0 && (
        <View testID="budget-budgeted">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8 }}><SectionTitle>{tr('Budgets', 'Presupuestos')}</SectionTitle><T variant="footnote" color="textSecondary">{budgeted.length}</T></View>
          <View style={{ gap: 10 }}>
            {tileRows(budgeted).map((row) => (
              <View key={row[0]!.r.categoryId} style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>{row.map(({ r, i }) => tile(r, i))}</View>
                {row.map(({ r }) => <Unfold key={r.categoryId} open={editing === r.categoryId} gap={10}>{() => <View style={[box, { padding: 16, paddingTop: 6 }]}><BudgetEditor row={r} onDone={() => setEditing(null)} /></View>}</Unfold>)}
              </View>
            ))}
          </View>
        </View>
      )}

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
              <Unfold open={showIdle}>{() => rows(idle)}</Unfold>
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
            share.slices.length > 0 ? <SpendingRing share={share} base={share.slices.map((x) => x.id)} currency={cur} monthName={formatMonthYear(v.from).split(' ')[0]!} /> : <T color="textSecondary">{REPORTS_UI.noSpending}</T>
          ) : ring.slices.length > 0 ? (
            <SpendingRing share={{ ...share, slices: ring.slices, purchasesCents: ring.totalCents, spendingCents: ring.totalCents, refundsCents: 0 }} base={share.slices.map((x) => x.id)} currency={cur} monthName=""
              centre={ringTab === 'planned' ? tr('budgeted', 'presupuestado') : tr('left to spend', 'queda por gastar')} pctOf={ringTab === 'planned' ? tr('of the budget', 'del presupuesto') : tr('of what’s left', 'de lo que queda')}
              note={ringTab === 'planned' ? tr('Your monthly budgets. Categories without a budget aren’t included.', 'Tus presupuestos mensuales. Las categorías sin presupuesto no se incluyen.') : tr('What is left of each budget this month; an overspent budget has nothing left.', 'Lo que queda de cada presupuesto este mes; un presupuesto excedido no tiene nada restante.')} />
          ) : <T color="textSecondary">{ringTab === 'planned' ? tr('No budgets set yet.', 'Aún no hay presupuestos.') : tr('Nothing left in any budget this month.', 'No queda nada en ningún presupuesto este mes.')}</T>}
        </Card>
      )}
      </Arrive>
    </Screen>
  );

  /** Phase 27 (owner: "Daybreak with liquid budget tiles"): a budget as a glass tile that fills as it is spent. Tap to change it. */
  // plain functions, not components: a component declared in here would be a new one at every render, and its liquid would refill
  function tile(r: BudgetRow, i: number) {
    const pct = budgetRowPct(r);
    const open = editing === r.categoryId;
    const plannedCents = v.plannedByCategory.get(r.categoryId) ?? 0;
    return (
      <Press to={0.98} key={r.categoryId} testID={`budget-${r.categoryId}`} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityHint={tr('Changes or removes the monthly budget', 'Cambia o quita el presupuesto mensual')}
        onPress={() => setEditing(open ? null : r.categoryId)}
        style={[box, { flex: 1, minHeight: 168, overflow: 'hidden', paddingHorizontal: narrow ? 12 : 15, paddingTop: 14, paddingBottom: 12 }]}>
        <Liquid index={i} pct={pct} color={r.over ? liquidOver : liquid[i % liquid.length]!} label={tr(`${pct}% of budget spent`, `${pct}% del presupuesto gastado`)} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <T style={[{ flex: 1, fontFamily: FONT.semibold }, narrow && { fontSize: 14, lineHeight: 19 }]}>{r.name}</T>
          {!narrow && <CategoryIcon name={r.icon} color={c.text} size={18} />}
        </View>
        <View style={{ marginTop: 'auto', paddingTop: 12 }}>
          {r.over ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><AlertTriangle size={15} color={c.text} /><T variant="footnote" style={{ fontFamily: FONT.semibold }}>{tr('Over by', 'Excedido por')}</T></View>
              <Money cents={-(r.remainingCents ?? 0)} currency={cur} numberOfLines={1} adjustsFontSizeToFit style={TILE_FIG} />
            </>
          ) : (
            // the word moves under the amount when both do not fit: an amount is never cut
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 }}><Money cents={r.remainingCents ?? 0} currency={cur} numberOfLines={1} adjustsFontSizeToFit style={TILE_FIG} /><T variant="footnote">{tr('left', 'restantes')}</T></View>
          )}
          <T variant="footnote" num><Money cents={r.spentCents} currency={cur} variant="footnote" /> {tr('spent of', 'gastados de')} <Money cents={r.budgetCents ?? 0} currency={cur} variant="footnote" /></T>
          {plannedCents !== 0 && <T variant="footnote" testID={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(plannedCents, cur))}</T>}
        </View>
      </Press>
    );
  }

  /** A category without a budget: what was spent; tap to give it one. */
  function row(r: BudgetRow) {
    const isIdle = r.budgetCents === null && r.spentCents === 0 && !planned(r.categoryId); // Phase 9A: planned-only rows stay visible
    const open = editing === r.categoryId;
    return (
      <Pressable
        testID={`budget-${r.categoryId}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={tr('Sets a monthly budget', 'Establece un presupuesto mensual')}
        onPress={() => setEditing(open ? null : r.categoryId)}
        style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', gap: 8, opacity: pressed ? 0.7 : isIdle ? 0.6 : 1 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <CatCircle icon={r.icon} color={colors.get(r.categoryId)} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontFamily: FONT.semibold }} numberOfLines={2}>{r.name}</T>
          <T variant="footnote" color="textSecondary" num>
            <Money cents={r.spentCents} currency={cur} variant="footnote" color="textSecondary" />
          </T>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
          <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
          {(v.plannedByCategory.get(r.categoryId) ?? 0) !== 0 && <T variant="footnote" color="textSecondary" testID={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(v.plannedByCategory.get(r.categoryId)!, cur))}</T>}
        </View>
        </View>
      </Pressable>
    );
  }
}

const TILE_FIG = { fontFamily: FONT.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 } as const;
/** Two tiles to a row; with an odd number the first has a row of its own (as the web). */
function tileRows(list: BudgetRow[]): { r: BudgetRow; i: number }[][] {
  const all = list.map((r, i) => ({ r, i })), first = all.length % 2 ? [all.slice(0, 1)] : [];
  for (let i = first.length; i < all.length; i += 2) first.push(all.slice(i, i + 2));
  return first;
}

/** Set, change or remove one category's monthly budget (same command and parsing as the web Budget column). */
function BudgetEditor({ row, onDone }: { row: BudgetRow; onDone: () => void }) {
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const suggested = row.budgetCents === null && row.spentCents > 0; // Phase 64 (review L17), as the web: what was spent, to change or save
  const initial = suggested ? centsToDecimalString(row.spentCents) : row.budgetCents === null ? '' : centsToDecimalString(row.budgetCents);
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
        onChangeText={(t) => { setError(null); setValue(t.replace(/[^\d.,\-\u2212]/g, '')); }}
        keyboardType="decimal-pad"
        placeholder={tr('Monthly amount', 'Monto mensual')}
        accessibilityLabel={tr(`Monthly budget for ${row.name}`, `Presupuesto mensual para ${row.name}`)}
        invalid={!!error}
        autoFocus
        onSubmitEditing={() => void save(value)}
        testID="budget-input"
      />
      {error ? <T variant="footnote" color="negative" testID="budget-error">{error}</T> : <AmountNote text={value} currency={cur} />}
      {suggested && !error && <T variant="footnote" color="textSecondary" testID="budget-suggested">{tr('Filled in with what you spent that month. Change it if you want another amount.', 'Puesto con lo que gastaste ese mes. Cámbialo si quieres otro monto.')}</T>}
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
