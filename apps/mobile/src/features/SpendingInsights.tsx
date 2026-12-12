import { tr } from '@clarity/shared';
import { router } from 'expo-router';
import { TrendingDown, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import {
  SPENDING_INSUFFICIENT, SPENDING_INSUFFICIENT_TITLE, SPENDING_INTRO, SPENDING_MORE, SPENDING_NONE, SPENDING_NONE_TITLE, SPENDING_TITLE,
  INSIGHTS_LOADING, INSIGHTS_SHOW_DISMISSED, type SpendingCard,
} from '@clarity/insights';
import { useInsightStates, useSpendingView } from '../state/insights';
import { setAddPrefill } from '../state/nav';
import { Button, LinkButton } from '../ui/Button';
import { Badge, Card } from '../ui/Card';
import { IconBubble } from '../ui/ListRow';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { ChangedNote, DismissNote, ReviewedBadge, StateActions } from './InsightControls';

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
        <T variant="footnote" color="textTertiary" testID="spending-intro">{SPENDING_INTRO}</T>
        {v === null ? (
          <T color="textSecondary" testID="spending-loading">{INSIGHTS_LOADING}</T>
        ) : v.state === 'insufficient_history' ? (
          <View testID="spending-insufficient" style={{ gap: 4 }}>
            <T variant="headline">{SPENDING_INSUFFICIENT_TITLE}</T>
            <T color="textSecondary">{SPENDING_INSUFFICIENT(v.monthsWithRecords)}</T>
          </View>
        ) : v.state === 'none' ? (
          <View testID="spending-none" style={{ gap: 4 }}>
            <T variant="headline">{SPENDING_NONE_TITLE}</T>
            <T color="textSecondary">{SPENDING_NONE}</T>
            {v.checked.map((c) => <T key={c} variant="footnote" color="textTertiary">• {c}</T>)}
          </View>
        ) : (
          <>
            {v.cards.length === 0 && <T color="textSecondary" testID="spending-all-dismissed">{tr('All spending changes are dismissed for now.', 'Por ahora se descartaron todos los cambios de gasto.')}</T>}
            {v.cards.map((c, i) => <Change key={c.id} c={c} first={i === 0} />)}
            {v.moreCount > 0 && <T variant="footnote" color="textTertiary" testID="spending-more">{SPENDING_MORE(v.moreCount)}</T>}
            <T variant="footnote" color="textTertiary" testID="spending-checked">{tr(`Compared: ${v.checked.join(' ')}`, `Comparado: ${v.checked.join(' ')}`)}</T>
            <DismissNote />
            {v.dismissedCount > 0 && <LinkButton title={INSIGHTS_SHOW_DISMISSED(v.dismissedCount)} onPress={() => void states.restore(v.dismissedKeys)} testID="spending-restore" />}
          </>
        )}
      </View>
    </Card>
  );
}

function Fact({ k, v, testID }: { k: string; v: string; testID?: string }) {
  return (
    <View style={{ minWidth: '45%', flexGrow: 1, gap: 1 }}>
      <T variant="caption" color="textTertiary">{k}</T>
      <T style={{ fontFamily: 'Inter_600SemiBold' }} testID={testID}>{v}</T>
    </View>
  );
}

function Change({ c, first }: { c: SpendingCard; first: boolean }) {
  const { c: col } = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = c.direction === 'up' ? TrendingUp : TrendingDown;
  return (
    <View testID="spending-insight" style={{ gap: 8, paddingTop: 12, marginTop: first ? 4 : 8, borderTopWidth: first ? 0 : 1, borderTopColor: col.border }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <IconBubble><Icon size={16} color={col.textSecondary} /></IconBubble>
        <View style={{ flex: 1, gap: 6 }}>
          <T variant="headline" accessibilityRole="header">{c.title}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Badge label={c.groupLabel} />
            <View testID="spending-direction"><Badge label={c.direction === 'up' ? tr('More than usual', 'Más de lo habitual') : tr('Less than usual', 'Menos de lo habitual')} tone={c.direction === 'up' ? 'warn' : 'accent'} /></View>
            {c.currencyNote && <View testID="spending-currency"><Badge label={c.currencyNote} /></View>}
            <ReviewedBadge c={c} />
          </View>
        </View>
      </View>
      <ChangedNote c={c} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, columnGap: 12 }}>
        <Fact k={tr('Period', 'Periodo')} v={c.periodText} testID="spending-period" />
        <Fact k={tr('Recorded', 'Registrado')} v={c.amountText} testID="spending-amount" />
        <Fact k={tr('Usual (median)', 'Habitual (mediana)')} v={c.medianText} testID="spending-median" />
        <Fact k={tr('Change', 'Cambio')} v={c.changeText} testID="spending-change" />
      </View>
      <T color="textSecondary" testID="spending-sentence">{c.sentence}</T>
      <LinkButton title={open ? tr('Hide months and transactions', 'Ocultar meses y movimientos') : tr('Months compared and transactions', 'Meses comparados y movimientos')} onPress={() => setOpen((x) => !x)} testID="spending-toggle" />
      {open && (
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
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <StateActions c={c} title={`${c.title} (${c.periodText})`} label={`${c.title}, ${c.periodText}`} prefix="spending" dismissKind={'secondary'} />
      </View>
    </View>
  );
}
