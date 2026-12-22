import { tr } from '@clarity/shared';
import { router } from 'expo-router';
import { TrendingDown, TrendingUp } from 'lucide-react-native';
import { View } from 'react-native';
import {
  SPENDING_INSUFFICIENT, SPENDING_INSUFFICIENT_TITLE, SPENDING_INTRO, SPENDING_MORE, SPENDING_NONE, SPENDING_NONE_TITLE, SPENDING_TITLE,
  INSIGHTS_LOADING, INSIGHTS_PAGE, INSIGHTS_SHOW_DISMISSED, spendingLine, type SpendingCard,
} from '@clarity/insights';
import { useInsightStates, useSpendingView } from '../state/insights';
import { setAddPrefill } from '../state/nav';
import { LinkButton } from '../ui/Button';
import { Badge, Card } from '../ui/Card';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { Fact, Facts, Finding, HowCompared, StateActions } from './InsightControls';

/**
 * Phase 6D: changes in recorded spending, on the Insights screen (packages/insights `buildSpendingView`). Read-only:
 * nothing here changes a record, a budget or a schedule. Dismissing hides a change for this session only.
 */
export function SpendingInsights() {
  const v = useSpendingView();
  const states = useInsightStates();
  return (
    <Card title={`${SPENDING_TITLE}${v && v.cards.length > 0 ? ` · ${v.cards.length}` : ''}`}>
      <View testID="spending" style={{ gap: 6 }}>
        {v === null ? (
          <T color="textSecondary" testID="spending-loading">{INSIGHTS_LOADING}</T>
        ) : (
          <>
            {v.state === 'insufficient_history' && <T testID="spending-insufficient">{SPENDING_INSUFFICIENT_TITLE}</T>}
            {v.state === 'none' && <T testID="spending-none">{SPENDING_NONE_TITLE}</T>}
            {v.state === 'ready' && v.cards.length === 0 && <T testID="spending-all-dismissed">{tr('All spending changes are dismissed for now.', 'Por ahora se descartaron todos los cambios de gasto.')}</T>}
            {v.cards.map((c, i) => <Change key={c.id} c={c} first={i === 0} />)}
            {v.moreCount > 0 && <T variant="footnote" color="textTertiary" testID="spending-more">{SPENDING_MORE(v.moreCount)}</T>}
            {v.dismissedCount > 0 && <LinkButton title={INSIGHTS_SHOW_DISMISSED(v.dismissedCount)} onPress={() => void states.restore(v.dismissedKeys)} testID="spending-restore" />}
            <HowCompared testID="spending-how">
              <View testID="spending-checked" style={{ gap: 4 }}>
                {v.state === 'none' && <T variant="footnote" color="textTertiary">{SPENDING_NONE}</T>}
                {v.state === 'insufficient_history' && <T variant="footnote" color="textTertiary">{SPENDING_INSUFFICIENT(v.monthsWithRecords)}</T>}
                {v.checked.map((c) => <T key={c} variant="footnote" color="textTertiary">• {c}</T>)}
              </View>
              <T variant="footnote" color="textTertiary" testID="spending-intro">{SPENDING_INTRO}</T>
            </HowCompared>
          </>
        )}
      </View>
    </Card>
  );
}

function Change({ c, first }: { c: SpendingCard; first: boolean }) {
  const { c: col } = useTheme();
  const Icon = c.direction === 'up' ? TrendingUp : TrendingDown;
  return (
    <Finding testID="spending-insight" toggleID="spending-toggle" first={first} icon={<Icon size={16} color={col.textSecondary} />} title={c.title} line={spendingLine(c)} c={c}
      badges={c.currencyNote && <View testID="spending-currency"><Badge label={c.currencyNote} /></View>}
      actions={<StateActions c={c} title={`${c.title} (${c.periodText})`} label={`${c.title}, ${c.periodText}`} prefix="spending" dismissKind="secondary" />}>
      <T variant="headline">{INSIGHTS_PAGE.compared}</T>
      <T color="textSecondary" testID="spending-sentence">{c.sentence}</T>
      <Facts>
        <Fact k={c.groupLabel} v={c.direction === 'up' ? tr('More than usual', 'Más de lo habitual') : tr('Less than usual', 'Menos de lo habitual')} testID="spending-direction" />
        <Fact k={tr('Period', 'Periodo')} v={c.periodText} testID="spending-period" />
        <Fact k={tr('Recorded', 'Registrado')} v={c.amountText} testID="spending-amount" />
        <Fact k={tr('Usual (median)', 'Habitual (mediana)')} v={c.medianText} testID="spending-median" />
        <Fact k={tr('Change', 'Cambio')} v={c.changeText} testID="spending-change" />
      </Facts>
      <View style={{ gap: 4 }} testID="spending-evidence">
        <T variant="footnote" color="textTertiary" testID="spending-accounts">{c.accountsText}{c.skippedText ? ` ${c.skippedText}` : ''}</T>
        <T variant="footnote" color="textTertiary">{tr('Recorded in the months compared (the usual amount is their median):', 'Registrado en los meses comparados (el monto habitual es su mediana):')}</T>
        {c.history.map((h) => <T key={h.label} variant="footnote" color="textSecondary">{h.label}: {h.amountText}</T>)}
        <T variant="footnote" color="textTertiary" style={{ marginTop: 4 }}>{tr(`${c.periodText}: ${c.evidence.length} transaction${c.evidence.length === 1 ? '' : 's'}`, `${c.periodText}: ${c.evidence.length} ${c.evidence.length === 1 ? 'movimiento' : 'movimientos'}`)}</T>
        {c.evidence.map((e) => (
          <LinkButton key={`${e.transactionId}:${e.amountText}`} title={`${e.dateText} · ${e.label} · ${e.amountText}`} accessibilityLabel={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)}
            onPress={() => { setAddPrefill({ editId: e.transactionId }); router.push('/add'); }} testID="spending-evidence-row" />
        ))}
      </View>
    </Finding>
  );
}
