import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BUDGET_UI, budgetRowPct, buildBudgetView, shiftMonth, updateCategory } from '@clarity/data';
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, parseAmountDetailed, parseAmountInput, type Cents } from '@clarity/shared';
import { useData, useRun, useSession } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { Card, Divider } from '../src/ui/Card';
import { Input } from '../src/ui/Field';
import { CategoryIcon } from '../src/ui/icons';
import { Meter } from '../src/ui/Meter';
import { Note } from '../src/ui/Note';
import { Money } from '../src/ui/Money';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { FONT, useTheme } from '../src/ui/theme';
import { AmountNote } from '../src/ui/AmountNote';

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
  const v = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  const b = v.summary;
  const mark = v.isCurrent && v.anyBudget ? v.monthPct : null;

  return (
    <SubScreen title={BUDGET_UI.title}>
      <T variant="callout" color="textSecondary">{BUDGET_UI.intro}</T>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} accessibilityRole="toolbar" accessibilityLabel="Month">
        <NavButton label="Previous month" onPress={() => { setEditing(null); setMonth(shiftMonth(month, -1)); }} testID="budget-prev"><ChevronLeft size={22} color={c.accent} /></NavButton>
        <T variant="headline" accessibilityLiveRegion="polite" testID="budget-month">{formatMonthYear(v.from)}</T>
        <NavButton label="Next month" disabled={month >= thisMonth} onPress={() => { setEditing(null); setMonth(shiftMonth(month, 1)); }} testID="budget-next"><ChevronRight size={22} color={month >= thisMonth ? c.textTertiary : c.accent} /></NavButton>
      </View>

      {v.currencyNote && <Note testID="currency-note">{v.currencyNote}</Note>}

      <Card>
        <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }}>{b.remainingCents < 0 ? 'Over budget' : 'Left to spend'}</T>
        <Money cents={Math.abs(b.remainingCents)} currency={cur} variant="display" color={b.remainingCents < 0 ? 'negative' : 'text'} testID="budget-left" />
        <T variant="footnote" color="textSecondary" testID="budget-status">{v.status}</T>
        <View style={{ marginTop: 14, marginBottom: 4 }}>
          <Meter large pct={v.totalPct} over={b.remainingCents < 0} mark={mark} testID="budget-meter"
            label={v.anyBudget ? `${v.totalPct}% of the budget spent${v.isCurrent ? `, ${v.monthPct}% of the month gone` : ''}` : 'No budget set'} />
        </View>
        {mark !== null && <T variant="footnote" color="textTertiary" style={{ marginTop: 6 }}>{BUDGET_UI.monthMark(v.monthPct)}</T>}
        <Divider />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <Figure label="Budgeted" sub="per month"><Money cents={b.budgetedCents} currency={cur} variant="headline" testID="budget-total" /></Figure>
          <Figure label="Spent" sub={b.spentUnbudgetedCents > 0 ? <>plus <Money cents={b.spentUnbudgetedCents} currency={cur} variant="footnote" color="textSecondary" /> not budgeted</> : 'in budgeted categories'}>
            <Money cents={b.spentBudgetedCents} currency={cur} variant="headline" testID="budget-spent" />
          </Figure>
        </View>
        {/* Phase 9A (audit M1): planned transactions dated later this month are shown, never counted as spent */}
        {v.plannedCents !== 0 && <T variant="footnote" color="textSecondary" style={{ marginTop: 10 }} testID="budget-planned">{BUDGET_UI.plannedTotal(formatCents(v.plannedCents, cur))} {BUDGET_UI.plannedRule}</T>}
      </Card>

      {!v.anyBudget && <Note>{BUDGET_UI.howToMobile}</Note>}

      {v.groups.map(([group, rows]) => (
        <Card key={group} title={group}>
          {rows.map((r, i) => (
            <View key={r.categoryId}>
              {i > 0 && <View style={{ height: 1, backgroundColor: c.border, marginVertical: 10 }} />}
              <Row r={r} />
              {editing === r.categoryId && <BudgetEditor row={r} onDone={() => setEditing(null)} />}
            </View>
          ))}
        </Card>
      ))}

      {b.uncategorizedCents > 0 && (
        <Card title="Uncategorized">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} testID="budget-uncategorized">
            <CategoryIcon name="tag" color={c.textSecondary} />
            <T style={{ flex: 1 }}>{BUDGET_UI.uncategorized}</T>
            <View style={{ alignItems: 'flex-end' }}>
              <Money cents={b.uncategorizedCents} currency={cur} style={{ fontFamily: FONT.semibold }} />
              <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
            </View>
          </View>
        </Card>
      )}
    </SubScreen>
  );

  function Row({ r }: { r: BudgetRow }) {
    const pct = budgetRowPct(r);
    const idle = r.budgetCents === null && r.spentCents === 0 && !v.plannedByCategory.get(r.categoryId); // Phase 9A: planned-only rows stay visible
    const open = editing === r.categoryId;
    return (
      <Pressable
        testID={`budget-${r.categoryId}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={r.budgetCents === null ? 'Sets a monthly budget' : 'Changes or removes the monthly budget'}
        onPress={() => setEditing(open ? null : r.categoryId)}
        style={({ pressed }) => ({ gap: 8, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : idle ? 0.6 : 1 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <CategoryIcon name={r.icon} color={c.textSecondary} />
          <T style={{ flex: 1, fontFamily: FONT.medium }} numberOfLines={2}>{r.name}</T>
          <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
            <T num style={{ fontFamily: FONT.semibold }}>
              <Money cents={r.spentCents} currency={cur} style={{ fontFamily: FONT.semibold }} />
              {r.budgetCents !== null && <T color="textTertiary"> of <Money cents={r.budgetCents} currency={cur} color="textTertiary" /></T>}
            </T>
            {r.remainingCents === null ? (
              <T variant="footnote" color="textTertiary">{BUDGET_UI.notBudgeted}</T>
            ) : r.over ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <AlertTriangle size={13} color={c.negative} />
                <T variant="footnote" color="negative">Over by <Money cents={-r.remainingCents} currency={cur} variant="footnote" color="negative" /></T>
              </View>
            ) : (
              <T variant="footnote" color="textSecondary"><Money cents={r.remainingCents} currency={cur} variant="footnote" color="textSecondary" /> left</T>
            )}
            {(v.plannedByCategory.get(r.categoryId) ?? 0) !== 0 && <T variant="footnote" color="textSecondary" testID={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(v.plannedByCategory.get(r.categoryId)!, cur))}</T>}
          </View>
        </View>
        {r.budgetCents !== null && <Meter pct={pct} over={r.over} mark={v.isCurrent ? v.monthPct : null} label={`${pct}% of budget spent`} />}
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

function Figure({ label, sub, children }: { label: string; sub: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 120, gap: 2 }}>
      <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }}>{label}</T>
      {children}
      <T variant="footnote" color="textSecondary">{sub}</T>
    </View>
  );
}
