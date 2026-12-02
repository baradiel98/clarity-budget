import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BUDGET_UI, budgetPace, budgetRingSlices, budgetRowPct, buildBudgetView, buildSpendingShare, paceWords, REPORTS_UI, shiftMonth, updateCategory, type BudgetRingTab } from '@clarity/data';

const RING_TAB = { planned: 'Planned', spent: 'Spent', left: 'Left' } as const;
const RING_TITLE = { planned: 'How it’s planned', spent: 'Where it went', left: 'What’s left' } as const;
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, monthNameLong, parseAmountDetailed, parseAmountInput, type Cents } from '@clarity/shared';
import { useData, useRun, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Input } from '../../src/ui/Field';
import { Meter } from '../../src/ui/Meter';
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
  const { c } = useTheme();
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
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8 }} accessibilityRole="toolbar" accessibilityLabel="Month">
        <NavButton label="Previous month" onPress={() => { setEditing(null); setMonth(shiftMonth(month, -1)); }} testID="budget-prev"><ChevronLeft size={22} color={c.accent} /></NavButton>
        <T variant="headline" accessibilityLiveRegion="polite" testID="budget-month">{formatMonthYear(v.from)}</T>
        <NavButton label="Next month" disabled={month >= thisMonth} onPress={() => { setEditing(null); setMonth(shiftMonth(month, 1)); }} testID="budget-next"><ChevronRight size={22} color={month >= thisMonth ? c.textTertiary : c.accent} /></NavButton>
      </View>

      {v.currencyNote && <Note testID="currency-note">{v.currencyNote}</Note>}

      <Card>
        <T variant="callout" color="textTertiary" style={{ fontFamily: FONT.medium }}>{b.remainingCents < 0 ? 'Over budget' : 'Left to spend'}</T>
        <Money cents={Math.abs(b.remainingCents)} currency={cur} variant="hero" splitCents color={b.remainingCents < 0 ? 'negative' : 'text'} testID="budget-left" numberOfLines={1} adjustsFontSizeToFit />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, marginBottom: 6 }}>
          <T variant="footnote" color="textSecondary"><Money cents={b.spentBudgetedCents} currency={cur} variant="footnote" testID="budget-spent" style={{ fontFamily: FONT.semibold }} /> spent</T>
          <T variant="footnote" color="textSecondary">of <Money cents={b.budgetedCents} currency={cur} variant="footnote" testID="budget-total" style={{ fontFamily: FONT.semibold }} /></T>
        </View>
        <Meter large pct={v.totalPct} over={b.remainingCents < 0} mark={mark} testID="budget-meter"
          label={v.anyBudget ? `${v.totalPct}% of the budget spent${v.isCurrent ? `, ${v.monthPct}% of the month gone` : ''}` : 'No budget set'} />
        {mark !== null && <T variant="footnote" color="textTertiary" style={{ marginTop: 6 }}>{BUDGET_UI.monthMark(v.monthPct)}</T>}
        <T variant="footnote" color="textSecondary" testID="budget-status" style={{ marginTop: 6 }}>{v.status}</T>
        {b.spentUnbudgetedCents > 0 && <T variant="footnote" color="textTertiary">Plus <Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" color="textTertiary" /> not budgeted.</T>}
        {/* Phase 9A (audit M1): planned transactions dated later this month are shown, never counted as spent */}
        {v.plannedCents !== 0 && <T variant="footnote" color="textSecondary" style={{ marginTop: 10 }} testID="budget-planned">{BUDGET_UI.plannedTotal(formatCents(v.plannedCents, cur))} {BUDGET_UI.plannedRule}</T>}
      </Card>

      {pace && words && (
        <Card title="This month’s pace" testID="budget-pace">
          <PaceChart pace={pace} flag={words.flag} under={words.under} testID="budget-pace-chart" label={`This month’s pace: ${words.line}`} />
          <PaceLegend month={formatMonthYear(today).split(' ')[0]!} lastMonth={monthNameLong(pace.lastMonthLabel.m)} />
          <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: words.under ? c.positiveSoft : c.negativeSoft }}>
            <T variant="footnote" testID="budget-pace-line" style={{ fontFamily: 'Inter_500Medium' }}>{words.line}</T>
          </View>
        </Card>
      )}

      {!v.anyBudget && <Note>{BUDGET_UI.howToMobile}</Note>}

      {budgeted.length > 0 && <Card title="Budgets" right={<T variant="footnote" color="textTertiary">{budgeted.length}</T>} testID="budget-budgeted">{rows(budgeted)}</Card>}

      {(unbudgeted.length > 0 || idle.length > 0 || b.uncategorizedCents > 0) && (
        <Card title={BUDGET_UI.notBudgeted} right={b.spentUnbudgetedCents > 0 ? <T variant="footnote" color="textTertiary"><Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" color="textTertiary" /> spent</T> : undefined} testID="budget-unbudgeted">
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
                <T color="accent" style={{ fontFamily: FONT.semibold }}>{showIdle ? 'Hide' : 'Show'} {idle.length} categor{idle.length === 1 ? 'y' : 'ies'} with no spending</T>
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
              centre={ringTab === 'planned' ? 'budgeted' : 'left to spend'} pctOf={ringTab === 'planned' ? 'of the budget' : 'of what’s left'}
              note={ringTab === 'planned' ? 'Your monthly budgets. Categories without a budget aren’t included.' : 'What is left of each budget this month; an overspent budget has nothing left.'} />
          ) : <T color="textSecondary">{ringTab === 'planned' ? 'No budgets set yet.' : 'Nothing left in any budget this month.'}</T>}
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
        accessibilityHint={r.budgetCents === null ? 'Sets a monthly budget' : 'Changes or removes the monthly budget'}
        onPress={() => setEditing(open ? null : r.categoryId)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, opacity: pressed ? 0.7 : isIdle ? 0.6 : 1 })}
      >
        {r.budgetCents !== null ? (
          <View accessible accessibilityRole="image" accessibilityLabel={`${pct}% of budget spent`}>
            <BudgetRing pct={pct} over={r.over} monthPct={v.isCurrent ? v.monthPct : null} color={colors.get(r.categoryId)} icon={r.icon} />
          </View>
        ) : (
          <View style={{ width: 48, alignItems: 'center' }}><CatCircle icon={r.icon} color={colors.get(r.categoryId)} size={34} /></View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontFamily: FONT.semibold }} numberOfLines={2}>{r.name}</T>
          <T variant="footnote" color="textTertiary" num>
            <Money cents={r.spentCents} currency={cur} variant="footnote" color="textTertiary" />
            {r.budgetCents !== null && <T variant="footnote" color="textTertiary"> of <Money cents={r.budgetCents} currency={cur} variant="footnote" color="textTertiary" /></T>}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
          {r.remainingCents === null ? (
            <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
          ) : r.over ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={13} color={c.negative} />
              <T color="negative" style={{ fontFamily: FONT.semibold }}>Over by <Money cents={-r.remainingCents} currency={cur} color="negative" style={{ fontFamily: FONT.semibold }} /></T>
            </View>
          ) : (
            <T style={{ fontFamily: FONT.bold }}><Money cents={r.remainingCents} currency={cur} style={{ fontFamily: FONT.bold }} /><T variant="footnote" color="textTertiary"> left</T></T>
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
      return setError(!why.ok && why.reason === 'ambiguous' ? why.message : 'Enter an amount, like 250 or 250.00.');
    }
    setBusy(true);
    const r = await run((ctx) => updateCategory(ctx, row.categoryId, { budgetCents: next }), { undoLabel: `Budget for ${row.name}` });
    setBusy(false);
    if (!r.ok) return setError(r.errors[0]?.message ?? 'Could not save the budget');
    onDone();
  };
  return (
    <View style={{ gap: 8, marginTop: 10 }} testID="budget-editor">
      <Input
        value={value}
        onChangeText={(t) => { setError(null); setValue(t.replace(/[^\d.,]/g, '')); }}
        keyboardType="decimal-pad"
        placeholder="Monthly amount"
        accessibilityLabel={`Monthly budget for ${row.name}`}
        invalid={!!error}
        autoFocus
        onSubmitEditing={() => void save(value)}
        testID="budget-input"
      />
      {error ? <T variant="footnote" color="negative" testID="budget-error">{error}</T> : <AmountNote text={value} currency={cur} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small title="Save" busy={busy} onPress={() => void save(value)} testID="budget-save" style={{ minHeight: 44 }} />
        {row.budgetCents !== null && <Button small kind="secondary" title="Remove budget" onPress={() => void save('')} testID="budget-remove" style={{ minHeight: 44 }} />}
        <Button small kind="ghost" title="Cancel" onPress={onDone} style={{ minHeight: 44 }} />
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
