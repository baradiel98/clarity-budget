import { router } from 'expo-router';
import { Repeat } from 'lucide-react-native';
import { View } from 'react-native';
import {
  INSIGHTS_ALL_DISMISSED, INSIGHTS_ALL_DISMISSED_TITLE, INSIGHTS_ALREADY_SCHEDULED, INSIGHTS_BOUNDARY, INSIGHTS_INSUFFICIENT,
  INSIGHTS_INSUFFICIENT_TITLE, INSIGHTS_INTRO, INSIGHTS_LIKELY_HINT, INSIGHTS_LIKELY_TITLE, INSIGHTS_LOADING, INSIGHTS_NONE, INSIGHTS_PAGE,
  INSIGHTS_POSSIBLE_HINT, INSIGHTS_POSSIBLE_TITLE, INSIGHTS_TITLE, SCHEDULE_PROPOSAL_UI, repeatedLine, scheduleProposal, type InsightCard,
} from '@clarity/insights';
import { useSession, useStore } from '../src/state/session';
import { useToast } from '../src/ui/Toast';
import { setRecurringEdit } from './recurring';
import { TERMS, tr } from '@clarity/shared';
import { useInsightStates, useInsightsView, useSpendingView, useUnusualView } from '../src/state/insights';
import { SpendingInsights } from '../src/features/SpendingInsights';
import { UnusualInsights } from '../src/features/UnusualInsights';
import { openTx, setAddPrefill } from '../src/state/nav';
import { Button, LinkButton } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { LeavingRows } from '../src/ui/Unfold';
import { DismissNote, Fact, Facts, Finding, HowCompared, Restore, StateActions } from '../src/features/InsightControls';

/**
 * Phase 6B: repeated payments found in the recorded transactions (packages/insights). Read-only: nothing here changes a
 * record, the schedule or any figure. Dismissing hides an insight for this session only (until Clarity locks).
 */
export default function Insights() {
  const view = useInsightsView();
  const states = useInsightStates();
  const spending = useSpendingView();
  const unusual = useUnusualView();
  const shown = view ? view.likely.length + view.possible.length : 0;
  const anyFinding = shown + (spending?.cards.length ?? 0) + (unusual?.cards.length ?? 0) > 0;
  return (
    <SubScreen title={INSIGHTS_TITLE} backLabel={null}>
      <Card title={`${INSIGHTS_PAGE.repeated}${shown > 0 ? ` · ${shown}` : ''}`}>
        <View testID="repeated" style={{ gap: 8 }}>
          {view === null ? (
            <T color="textSecondary" testID="insights-loading" accessibilityRole="text" accessibilityLiveRegion="polite">{INSIGHTS_LOADING}</T>
          ) : view.state === 'none' ? (
            <T testID="insights-none">{INSIGHTS_PAGE.noRepeated(view)}</T>
          ) : view.state === 'insufficient_history' ? (
            <View testID="insights-insufficient" style={{ gap: 8 }}>
              <T>{INSIGHTS_INSUFFICIENT_TITLE}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button small title={TERMS.addTransaction} onPress={() => { setAddPrefill(null); router.push('/add'); }} />
                <Button small kind="secondary" title={TERMS.importStatement} onPress={() => router.push('/import')} />
              </View>
            </View>
          ) : (
            // a group closes with its last finding in it; the line that all are dismissed opens meanwhile, so the card shrinks once instead of dipping
            <LeavingRows gap={8} rows={[...([['likely', view.likely], ['possible', view.possible]] as const).flatMap(([key, cards], k) => (cards.length === 0 ? [] : [{ key, node: (
              <View testID={`insights-${key}`}><LeavingRows rows={cards.map((c, i) => ({ key: c.id, node: <Insight c={c} first={i === 0 && (k === 0 || view.likely.length === 0)} /> }))} /></View>
            ) }])), ...(view.likely.length + view.possible.length === 0 ? [{ key: 'none', node: (
              <View testID="insights-all-dismissed" style={{ gap: 4 }}>
                <T>{INSIGHTS_ALL_DISMISSED_TITLE}</T>
                <T variant="footnote" color="textTertiary">{INSIGHTS_ALL_DISMISSED}</T>
              </View>
            ) }] : [])]} />
          )}
          {view && <Restore gap={8} count={view.dismissedCount} onPress={() => void states.restore(view.dismissedKeys)} testID="insights-restore" />}
          {view && (
            <HowCompared testID="insights-how">
              {view.state === 'none' && <T variant="footnote" color="textTertiary">{INSIGHTS_NONE}</T>}
              {view.state === 'insufficient_history' && <T variant="footnote" color="textTertiary">{INSIGHTS_INSUFFICIENT}</T>}
              {view.state === 'ready' && <T variant="footnote" color="textTertiary">{INSIGHTS_LIKELY_TITLE}: {INSIGHTS_LIKELY_HINT}</T>}
              {view.state === 'ready' && <T variant="footnote" color="textTertiary">{INSIGHTS_POSSIBLE_TITLE}: {INSIGHTS_POSSIBLE_HINT}</T>}
              {view.alreadyScheduledCount > 0 && <T variant="footnote" color="textTertiary" testID="insights-already-scheduled">{INSIGHTS_ALREADY_SCHEDULED(view.alreadyScheduledCount)}</T>}
            </HowCompared>
          )}
        </View>
      </Card>
      {/* Phase 6D: changes in recorded spending */}
      <SpendingInsights />
      {/* Phase 6E: unusual activity */}
      <UnusualInsights />
      {/* the same qualification as the website's summary: always in view */}
      <T variant="footnote" color="textSecondary" testID="insights-basis">{INSIGHTS_PAGE.basis}</T>
      {anyFinding && <DismissNote testID="insights-dismiss-note" />}
      <HowCompared testID="insights-about" title={tr('How Insights works', 'Cómo funciona el análisis')}>
        <T variant="footnote" color="textTertiary" testID="insights-intro">{INSIGHTS_INTRO}</T>
        <T variant="footnote" color="textTertiary" testID="insights-boundary">{INSIGHTS_BOUNDARY}</T>
      </HowCompared>
    </SubScreen>
  );
}

function Insight({ c, first }: { c: InsightCard; first: boolean }) {
  const { c: col } = useTheme();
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
    <Finding testID="insight" toggleID="insight-why-toggle" first={first} icon={<Repeat size={16} color={col.textSecondary} />} title={c.payee} line={repeatedLine(c)} c={c}
      badges={<>
        <View testID="insight-confidence"><Badge label={c.confidenceLabel} tone={c.confidence === 'likely' ? 'accent' : 'warn'} /></View>
        {c.currencyNote && <View testID="insight-currency"><Badge label={c.currencyNote} /></View>}
      </>}
      notes={<>
        {c.scheduledNote && <View testID="insight-scheduled"><T variant="footnote" color="warning">{c.scheduledNote}</T></View>}
        {c.inactiveText && <T variant="footnote" color="textTertiary" testID="insight-inactive">{c.inactiveText}</T>}
      </>}
      main={<Button small kind="secondary" title={SCHEDULE_PROPOSAL_UI.action} onPress={addToPlanning} testID="insight-add-planning" accessibilityLabel={`${SCHEDULE_PROPOSAL_UI.action}: ${c.payee}`} />}
      actions={<StateActions c={c} title={c.payee} label={c.payee} prefix="insight" dismissKind="secondary" />}>
      <T variant="headline">{tr('Why Clarity found this', 'Por qué Clarity lo encontró')}</T>
      <T color="textSecondary" testID="insight-why">{c.why}</T>
      <Facts>
        <Fact k={tr('Amount', 'Monto')} v={c.amountText} testID="insight-amount" />
        <Fact k={tr('How often', 'Frecuencia')} v={c.frequency} testID="insight-frequency" />
        <Fact k={tr('Amount pattern', 'Patrón del monto')} v={c.amountKind} />
        <Fact k={tr('Last payment', 'Último pago')} v={c.lastPaidText} testID="insight-last" />
        <Fact k={tr('Payments seen', 'Pagos vistos')} v={c.count} testID="insight-count" />
      </Facts>
      <View style={{ gap: 4 }} testID="insight-evidence">
        {c.evidence.map((e) => (
          <LinkButton key={e.transactionId} title={`${e.dateText} · ${e.accountName} · ${e.amountText}`} accessibilityLabel={tr(`Open payment: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`, `Abrir pago: ${c.payee}, ${e.dateText}, ${e.amountText}, ${e.accountName}`)}
            onPress={() => openTx(e.transactionId)} testID="insight-evidence-row" />
        ))}
      </View>
    </Finding>
  );
}
