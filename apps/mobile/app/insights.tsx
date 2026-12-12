import { router } from 'expo-router';
import { Repeat } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import {
  INSIGHTS_ALL_DISMISSED, INSIGHTS_ALL_DISMISSED_TITLE, INSIGHTS_ALREADY_SCHEDULED, INSIGHTS_BOUNDARY, INSIGHTS_INSUFFICIENT,
  INSIGHTS_INSUFFICIENT_TITLE, INSIGHTS_INTRO, INSIGHTS_LIKELY_HINT, INSIGHTS_LIKELY_TITLE, INSIGHTS_LOADING, INSIGHTS_NONE, INSIGHTS_NONE_TITLE,
  INSIGHTS_POSSIBLE_HINT, INSIGHTS_POSSIBLE_TITLE, INSIGHTS_SHOW_DISMISSED, INSIGHTS_TITLE, SCHEDULE_PROPOSAL_UI, scheduleProposal, type InsightCard,
} from '@clarity/insights';
import { useSession, useStore } from '../src/state/session';
import { useToast } from '../src/ui/Toast';
import { setRecurringEdit } from './recurring';
import { TERMS, tr } from '@clarity/shared';
import { useInsightStates, useInsightsView } from '../src/state/insights';
import { SpendingInsights } from '../src/features/SpendingInsights';
import { UnusualInsights } from '../src/features/UnusualInsights';
import { setAddPrefill } from '../src/state/nav';
import { Button, LinkButton } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { IconBubble } from '../src/ui/ListRow';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { ChangedNote, DismissNote, ReviewedBadge, StateActions } from '../src/features/InsightControls';

/**
 * Phase 6B: repeated payments found in the recorded transactions (packages/insights). Read-only: nothing here changes a
 * record, the schedule or any figure. Dismissing hides an insight for this session only (until Clarity locks).
 */
export default function Insights() {
  const view = useInsightsView();
  const states = useInsightStates();
  return (
    <SubScreen title={INSIGHTS_TITLE} backLabel={null}>
      <T color="textSecondary" testID="insights-intro">{INSIGHTS_INTRO}</T>
      <T variant="footnote" color="textTertiary" testID="insights-boundary">{INSIGHTS_BOUNDARY}</T>
      {view === null ? (
        <Card><T color="textSecondary" testID="insights-loading" accessibilityRole="text" accessibilityLiveRegion="polite">{INSIGHTS_LOADING}</T></Card>
      ) : view.state === 'insufficient_history' || view.state === 'none' ? (
        <Card>
          <View testID={view.state === 'none' ? 'insights-none' : 'insights-insufficient'} style={{ gap: 6 }}>
            <T variant="headline">{view.state === 'none' ? INSIGHTS_NONE_TITLE : INSIGHTS_INSUFFICIENT_TITLE}</T>
            <T color="textSecondary">{view.state === 'none' ? INSIGHTS_NONE : INSIGHTS_INSUFFICIENT}</T>
            {view.state === 'insufficient_history' && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                <Button small title={TERMS.addTransaction} onPress={() => { setAddPrefill(null); router.push('/add'); }} />
                <Button small kind="secondary" title={TERMS.importStatement} onPress={() => router.push('/import')} />
              </View>
            )}
          </View>
        </Card>
      ) : view.state === 'all_dismissed' ? (
        <Card>
          <View testID="insights-all-dismissed" style={{ gap: 6 }}>
            <T variant="headline">{INSIGHTS_ALL_DISMISSED_TITLE}</T>
            <T color="textSecondary">{INSIGHTS_ALL_DISMISSED}</T>
            <Button small kind="secondary" title={INSIGHTS_SHOW_DISMISSED(view.dismissedCount)} onPress={() => void states.restore(view.dismissedKeys)} testID="insights-restore" style={{ alignSelf: 'flex-start', marginTop: 6 }} />
          </View>
        </Card>
      ) : (
        <>
          {([['likely', INSIGHTS_LIKELY_TITLE, INSIGHTS_LIKELY_HINT, view.likely], ['possible', INSIGHTS_POSSIBLE_TITLE, INSIGHTS_POSSIBLE_HINT, view.possible]] as const).map(([key, title, hint, cards]) =>
            cards.length === 0 ? null : (
              <Card key={key} title={`${title} · ${cards.length}`}>
                <View testID={`insights-${key}`} style={{ gap: 4 }}>
                  <T variant="footnote" color="textTertiary">{hint}</T>
                  {cards.map((c, i) => <Insight key={c.id} c={c} first={i === 0} />)}
                </View>
              </Card>
            ),
          )}
          <DismissNote testID="insights-dismiss-note" />
          {view.dismissedCount > 0 && <LinkButton title={INSIGHTS_SHOW_DISMISSED(view.dismissedCount)} onPress={() => void states.restore(view.dismissedKeys)} testID="insights-restore" />}
        </>
      )}
      {view && view.alreadyScheduledCount > 0 && <T variant="footnote" color="textTertiary" testID="insights-already-scheduled">{INSIGHTS_ALREADY_SCHEDULED(view.alreadyScheduledCount)}</T>}
      {/* Phase 6D: changes in recorded spending */}
      <SpendingInsights />
      {/* Phase 6E: unusual activity */}
      <UnusualInsights />
    </SubScreen>
  );
}

function Fact({ k, v, testID }: { k: string; v: string | number; testID?: string }) {
  return (
    <View style={{ minWidth: '45%', flexGrow: 1, gap: 1 }}>
      <T variant="caption" color="textTertiary">{k}</T>
      <T style={{ fontFamily: 'Inter_600SemiBold' }} testID={testID}>{String(v)}</T>
    </View>
  );
}

function Insight({ c, first }: { c: InsightCard; first: boolean }) {
  const { c: col } = useTheme();
  const [open, setOpen] = useState(false);
  const { store } = useStore();
  const { today } = useSession();
  const toast = useToast();
  // Phase 8D: the existing scheduled-item form, prefilled; nothing is added until the user saves there
  const addToPlanning = () => {
    const d = store.data;
    const p = scheduleProposal(c.id, { transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today });
    if (!p) { toast({ message: tr('These payments are no longer found as a repeated payment. Nothing was added.', 'Estos pagos ya no se detectan como un pago repetido. No se agregó nada.') }); return; }
    setRecurringEdit({ kind: p.kind, proposal: p });
    try { router.push('/recurring'); } catch { setRecurringEdit({ kind: 'bill' }); }
  };
  return (
    <View testID="insight" style={{ gap: 10, paddingTop: 12, marginTop: first ? 4 : 8, borderTopWidth: first ? 0 : 1, borderTopColor: col.border }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <IconBubble><Repeat size={16} color={col.textSecondary} /></IconBubble>
        <View style={{ flex: 1, gap: 6 }}>
          <T variant="headline" accessibilityRole="header">{c.payee}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Badge label={c.kindLabel} />
            <View testID="insight-confidence"><Badge label={c.confidenceLabel} tone={c.confidence === 'likely' ? 'accent' : 'warn'} /></View>
            {c.currencyNote && <View testID="insight-currency"><Badge label={c.currencyNote} /></View>}
            <ReviewedBadge c={c} />
          </View>
        </View>
      </View>
      <ChangedNote c={c} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, columnGap: 12 }}>
        <Fact k={tr('Amount', 'Monto')} v={c.amountText} testID="insight-amount" />
        <Fact k={tr('How often', 'Frecuencia')} v={c.frequency} testID="insight-frequency" />
        <Fact k={tr('Amount pattern', 'Patrón del monto')} v={c.amountKind} />
        <Fact k={tr('Last payment', 'Último pago')} v={c.lastPaidText} testID="insight-last" />
        <Fact k={tr('Payments seen', 'Pagos vistos')} v={c.count} testID="insight-count" />
      </View>
      {c.scheduledNote && <View testID="insight-scheduled"><T variant="footnote" color="warning">{c.scheduledNote}</T></View>}
      {c.inactiveText && <T variant="footnote" color="textTertiary" testID="insight-inactive">{c.inactiveText}</T>}
      <LinkButton title={open ? tr('Hide why Clarity found this', 'Ocultar por qué Clarity encontró esto') : tr('Why Clarity found this', 'Por qué Clarity lo encontró')} onPress={() => setOpen((v) => !v)} testID="insight-why-toggle" />
      {open && (
        <View style={{ gap: 4 }} testID="insight-evidence">
          <T color="textSecondary" testID="insight-why">{c.why}</T>
          {c.evidence.map((e) => (
            <LinkButton key={e.transactionId} title={`${e.dateText} · ${e.accountName} · ${e.amountText}`} accessibilityLabel={tr(`Open payment: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`, `Abrir pago: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`)}
              onPress={() => { setAddPrefill({ editId: e.transactionId }); router.push('/add'); }} testID="insight-evidence-row" />
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small kind="secondary" title={SCHEDULE_PROPOSAL_UI.action} onPress={addToPlanning} testID="insight-add-planning" accessibilityLabel={`${SCHEDULE_PROPOSAL_UI.action}: ${c.payee}`} />
        <StateActions c={c} title={c.payee} label={c.payee} prefix="insight" dismissKind={'secondary'} />
      </View>
    </View>
  );
}
