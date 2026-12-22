import { tr } from '@clarity/shared';
import { router } from 'expo-router';
import { Copy, Repeat2, Store, TrendingUp } from 'lucide-react-native';
import { View } from 'react-native';
import {
  INSIGHTS_LOADING, INSIGHTS_PAGE, INSIGHTS_SHOW_DISMISSED, UNUSUAL_INSUFFICIENT, UNUSUAL_INSUFFICIENT_TITLE, UNUSUAL_INTRO,
  UNUSUAL_NONE, UNUSUAL_NONE_TITLE, UNUSUAL_TITLE, unusualLine, type UnusualCard,
} from '@clarity/insights';
import { useInsightStates, useUnusualView } from '../state/insights';
import { setAddPrefill } from '../state/nav';
import { Button, LinkButton } from '../ui/Button';
import { Badge, Card } from '../ui/Card';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { Fact, Facts, Finding, HowCompared, StateActions } from './InsightControls';

const ICON = { duplicate: Copy, large: TrendingUp, new_payee: Store, frequency: Repeat2 } as const;
const open = (id: string) => { setAddPrefill({ editId: id }); router.push('/add'); };

/**
 * Phase 6E: unusual activity on the Insights screen (packages/insights `buildUnusualView`). Read-only and cautious:
 * it says what stands out from the recorded history, never that anything is wrong. Dismissing is for this session only.
 */
export function UnusualInsights() {
  const v = useUnusualView();
  const states = useInsightStates();
  return (
    <Card title={`${UNUSUAL_TITLE}${v && v.cards.length > 0 ? ` · ${v.cards.length}` : ''}`}>
      <View testID="unusual" style={{ gap: 6 }}>
        {v === null ? (
          <T color="textSecondary">{INSIGHTS_LOADING}</T>
        ) : (
          <>
            {v.state === 'insufficient_history' && <T testID="unusual-insufficient">{UNUSUAL_INSUFFICIENT_TITLE}</T>}
            {v.state === 'none' && <T testID="unusual-none">{UNUSUAL_NONE_TITLE}</T>}
            {v.state === 'ready' && v.cards.length === 0 && <T testID="unusual-all-dismissed">{tr('All unusual-activity findings are dismissed for now.', 'Por ahora se descartaron todos los hallazgos de actividad inusual.')}</T>}
            {v.cards.map((c, i) => <Unusual key={c.id} c={c} first={i === 0} />)}
            {v.moreCount > 0 && <T variant="footnote" color="textTertiary" testID="unusual-more">{tr(`${v.moreCount} more not listed.`, `${v.moreCount} más sin mostrar.`)}</T>}
            {v.dismissedCount > 0 && <LinkButton title={INSIGHTS_SHOW_DISMISSED(v.dismissedCount)} onPress={() => void states.restore(v.dismissedKeys)} testID="unusual-restore" />}
            <HowCompared testID="unusual-how">
              {v.state === 'none' && <T variant="footnote" color="textTertiary">{UNUSUAL_NONE}</T>}
              {v.state === 'insufficient_history' && <T variant="footnote" color="textTertiary">{UNUSUAL_INSUFFICIENT}</T>}
              <T variant="footnote" color="textTertiary" testID="unusual-intro">{UNUSUAL_INTRO}</T>
            </HowCompared>
          </>
        )}
      </View>
    </Card>
  );
}

function Unusual({ c, first }: { c: UnusualCard; first: boolean }) {
  const { c: col } = useTheme();
  const Icon = ICON[c.kind];
  return (
    <Finding testID="unusual-insight" toggleID="unusual-toggle" first={first} icon={<Icon size={16} color={col.textSecondary} />} title={c.title} line={unusualLine(c)} c={c}
      badges={<>
        <View testID="unusual-kind"><Badge label={c.kindLabel} tone="warn" /></View>
        {c.currencyNote && <View testID="unusual-currency"><Badge label={c.currencyNote} /></View>}
      </>}
      main={c.transactionId && <Button small kind="secondary" title={tr('Open transaction', 'Abrir movimiento')} onPress={() => open(c.transactionId!)} testID="unusual-open" />}
      actions={<StateActions c={c} title={`${c.title} (${c.kindLabel.toLowerCase()})`} label={`${c.kindLabel}, ${c.title}, ${c.dateText}`} prefix="unusual" dismissKind="secondary" />}>
      <T variant="headline">{INSIGHTS_PAGE.compared}</T>
      <T color="textSecondary" testID="unusual-reason">{c.reason}</T>
      <Facts>
        <Fact k={c.kind === 'frequency' ? tr('Month', 'Mes') : tr('Date', 'Fecha')} v={c.dateText} testID="unusual-date" />
        <Fact k={c.kind === 'frequency' ? tr('Purchases', 'Compras') : tr('Amount', 'Monto')} v={c.amountText} testID="unusual-amount" />
      </Facts>
      <View style={{ gap: 4 }} testID="unusual-evidence">
        <T variant="footnote" color="textTertiary" testID="unusual-baseline">{c.baseline}</T>
        {c.evidence.map((e) => (
          <LinkButton key={e.transactionId} title={`${e.dateText} · ${e.label} · ${e.amountText}${e.note ? ` · ${e.note}` : ''}`} accessibilityLabel={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)} onPress={() => open(e.transactionId)} testID="unusual-evidence-row" />
        ))}
      </View>
    </Finding>
  );
}
