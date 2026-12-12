import { tr } from '@clarity/shared';
import { router } from 'expo-router';
import { Copy, Repeat2, Store, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import {
  INSIGHTS_LOADING, INSIGHTS_SHOW_DISMISSED, UNUSUAL_INSUFFICIENT, UNUSUAL_INSUFFICIENT_TITLE, UNUSUAL_INTRO,
  UNUSUAL_NONE, UNUSUAL_NONE_TITLE, UNUSUAL_TITLE, type UnusualCard,
} from '@clarity/insights';
import { useInsightStates, useUnusualView } from '../state/insights';
import { setAddPrefill } from '../state/nav';
import { Button, LinkButton } from '../ui/Button';
import { Badge, Card } from '../ui/Card';
import { IconBubble } from '../ui/ListRow';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { ChangedNote, DismissNote, ReviewedBadge, StateActions } from './InsightControls';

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
        <T variant="footnote" color="textTertiary" testID="unusual-intro">{UNUSUAL_INTRO}</T>
        {v === null ? (
          <T color="textSecondary">{INSIGHTS_LOADING}</T>
        ) : v.state === 'insufficient_history' ? (
          <View testID="unusual-insufficient" style={{ gap: 4 }}>
            <T variant="headline">{UNUSUAL_INSUFFICIENT_TITLE}</T>
            <T color="textSecondary">{UNUSUAL_INSUFFICIENT}</T>
          </View>
        ) : v.state === 'none' ? (
          <View testID="unusual-none" style={{ gap: 4 }}>
            <T variant="headline">{UNUSUAL_NONE_TITLE}</T>
            <T color="textSecondary">{UNUSUAL_NONE}</T>
          </View>
        ) : (
          <>
            {v.cards.length === 0 && <T color="textSecondary" testID="unusual-all-dismissed">{tr('All unusual-activity findings are dismissed for now.', 'Por ahora se descartaron todos los hallazgos de actividad inusual.')}</T>}
            {v.cards.map((c, i) => <Finding key={c.id} c={c} first={i === 0} />)}
            {v.moreCount > 0 && <T variant="footnote" color="textTertiary" testID="unusual-more">{tr(`${v.moreCount} more not listed.`, `${v.moreCount} más sin mostrar.`)}</T>}
            <DismissNote />
            {v.dismissedCount > 0 && <LinkButton title={INSIGHTS_SHOW_DISMISSED(v.dismissedCount)} onPress={() => void states.restore(v.dismissedKeys)} testID="unusual-restore" />}
          </>
        )}
      </View>
    </Card>
  );
}

function Finding({ c, first }: { c: UnusualCard; first: boolean }) {
  const { c: col } = useTheme();
  const [openWhy, setOpenWhy] = useState(false);
  const Icon = ICON[c.kind];
  return (
    <View testID="unusual-insight" style={{ gap: 8, paddingTop: 12, marginTop: first ? 4 : 8, borderTopWidth: first ? 0 : 1, borderTopColor: col.border }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <IconBubble><Icon size={16} color={col.textSecondary} /></IconBubble>
        <View style={{ flex: 1, gap: 6 }}>
          <T variant="headline" accessibilityRole="header">{c.title}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <View testID="unusual-kind"><Badge label={c.kindLabel} tone="warn" /></View>
            {c.currencyNote && <View testID="unusual-currency"><Badge label={c.currencyNote} /></View>}
            <ReviewedBadge c={c} />
          </View>
        </View>
      </View>
      <ChangedNote c={c} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
        <View style={{ gap: 1 }}><T variant="caption" color="textTertiary">{c.kind === 'frequency' ? tr('Month', 'Mes') : tr('Date', 'Fecha')}</T><T style={{ fontFamily: 'Inter_600SemiBold' }} testID="unusual-date">{c.dateText}</T></View>
        <View style={{ gap: 1 }}><T variant="caption" color="textTertiary">{c.kind === 'frequency' ? tr('Purchases', 'Compras') : tr('Amount', 'Monto')}</T><T style={{ fontFamily: 'Inter_600SemiBold' }} testID="unusual-amount">{c.amountText}</T></View>
      </View>
      <T color="textSecondary" testID="unusual-reason">{c.reason}</T>
      <LinkButton title={openWhy ? tr('Hide what it was compared with', 'Ocultar con qué se comparó') : tr('What it was compared with', 'Con qué se comparó')} onPress={() => setOpenWhy((x) => !x)} testID="unusual-toggle" />
      {openWhy && (
        <View style={{ gap: 4 }} testID="unusual-evidence">
          <T variant="footnote" color="textTertiary" testID="unusual-baseline">{c.baseline}</T>
          {c.evidence.map((e) => (
            <LinkButton key={e.transactionId} title={`${e.dateText} · ${e.label} · ${e.amountText}${e.note ? ` · ${e.note}` : ''}`} accessibilityLabel={tr(`Open transaction: ${e.label}, ${e.dateText}, ${e.amountText}`, `Abrir movimiento: ${e.label}, ${e.dateText}, ${e.amountText}`)} onPress={() => open(e.transactionId)} testID="unusual-evidence-row" />
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {c.transactionId && <Button small kind="secondary" title={tr('Open transaction', 'Abrir movimiento')} onPress={() => open(c.transactionId!)} testID="unusual-open" />}
        <StateActions c={c} title={`${c.title} (${c.kindLabel.toLowerCase()})`} label={`${c.kindLabel}, ${c.title}, ${c.dateText}`} prefix="unusual" dismissKind={'ghost'} />
      </View>
    </View>
  );
}
