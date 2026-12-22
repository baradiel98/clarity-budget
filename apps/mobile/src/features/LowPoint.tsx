import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { buildLowPointExplanation, LOW_CARD, LOW_SCHEDULED_SOURCE, LOW_NO_DROP, LOW_NOTHING, LOW_SOURCE, LOW_TITLE } from '@clarity/insights';
import type { DailyLedger } from '@clarity/engine';
import { formatWeekdayDate, LEDGER_DAY_LABEL, tr } from '@clarity/shared';
import { setAddPrefill } from '../state/nav';
import { LinkButton } from '../ui/Button';
import { Badge } from '../ui/Card';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { FoldArrow, Unfold } from '../ui/Unfold';

/**
 * Phase 6C: what leads to the lowest point of Planning's forecast, for the scope Planning shows. Every figure is the daily
 * ledger's own (packages/insights `buildLowPointExplanation`); nothing is recalculated and nothing is stored.
 */
export function LowPointPanel({ ledger, scopeName, onDayDetails, fold = false }: { ledger: DailyLedger; scopeName: string; onDayDetails: (date: string) => void; /** phones: the figure stays, what leads to it opens on request (open at once on a shortfall) */ fold?: boolean }) {
  const v = useMemo(() => buildLowPointExplanation(ledger, scopeName), [ledger, scopeName]);
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const canFold = fold && v.state === 'ready';
  const shown = !canFold || (chosen ?? v.low!.shortfall);
  const n = v.contributors.length;
  return (
    <View testID="low-point" style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, gap: 6, marginBottom: 8 }}>
      {canFold ? (
        <Pressable testID="low-point-fold" accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityLabel={LOW_TITLE} onPress={() => setChosen(!shown)} hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
          <T variant="headline" style={{ flex: 1 }}>{LOW_TITLE}</T>
          <FoldArrow open={shown} color={c.textTertiary} />
        </Pressable>
      ) : <T variant="headline" accessibilityRole="header">{LOW_TITLE}</T>}
      <T variant="caption" color="textTertiary">{shown ? `${scopeName} · ${LOW_SOURCE}` : scopeName}</T>
      {v.state !== 'ready' ? (
        <T color="textSecondary" testID="low-point-empty">{v.state === 'card' ? LOW_CARD : v.state === 'nothing_scheduled' ? LOW_NOTHING(v.throughText, v.startText) : LOW_NO_DROP(v.throughText, v.startText)}</T>
      ) : (
        <>
          <T style={{ fontFamily: 'Inter_600SemiBold' }} color={v.low!.shortfall ? 'negative' : 'text'} testID="low-point-headline">{v.low!.headline}</T>
          <Unfold open={shown} gap={6} style={{ gap: 6 }}>{() => <>
          <T variant="footnote" color="textSecondary" testID="low-point-start">{tr(`Start of today: ${v.startText} · ${n} item${n === 1 ? '' : 's'} through ${v.low!.dateText}`, `Inicio de hoy: ${v.startText} · ${n} ${n === 1 ? 'elemento' : 'elementos'} hasta el ${v.low!.dateText}`)}</T>
          {v.largest.map((l) => <T key={l} variant="footnote" testID="low-point-largest">{l}</T>)}
          <LinkButton title={open ? tr('Hide the items', 'Ocultar los elementos') : tr(`Show the ${n} item${n === 1 ? '' : 's'} in date order`, `Mostrar ${n === 1 ? 'el elemento' : `los ${n} elementos`} en orden de fecha`)} onPress={() => setOpen((x) => !x)} testID="low-point-toggle" />
          <Unfold open={open} gap={6}>{() => (
            <View testID="low-point-items" style={{ gap: 6 }}>
              {v.days.map((date) => (
                <View key={date} style={{ gap: 2 }}>
                  <LinkButton title={formatWeekdayDate(date)} accessibilityLabel={LEDGER_DAY_LABEL(formatWeekdayDate(date), scopeName)} onPress={() => onDayDetails(date)} />
                  {v.contributors.filter((x) => x.date === date).map((x) => (
                    <View key={x.key} testID="low-point-item" style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 4, gap: 2 }}>
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <T style={{ flex: 1 }} numberOfLines={2}>{x.label}</T>
                        <T num style={{ fontFamily: 'Inter_600SemiBold' }} color={x.deltaCents > 0 ? 'positive' : 'text'}>{x.deltaText}</T>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <Badge label={x.basisLabel} tone={x.estimated ? 'warn' : 'neutral'} />
                        <T variant="caption" color="textTertiary">{tr(`Balance after ${x.balanceAfterText}`, `Saldo después: ${x.balanceAfterText}`)}</T>
                      </View>
                      {x.source.kind === 'transaction' ? (
                        <LinkButton title={tr('Open transaction', 'Abrir movimiento')} accessibilityLabel={tr(`Open transaction: ${x.label}`, `Abrir movimiento: ${x.label}`)} onPress={() => { setAddPrefill({ editId: (x.source as { transactionId: string }).transactionId }); router.push('/add'); }} />
                      ) : x.source.kind === 'scheduled' ? (
                        <T variant="caption" color="textTertiary">{LOW_SCHEDULED_SOURCE(x.source.name, x.label, formatWeekdayDate(x.source.dueDate))}</T>
                      ) : null}
                      {x.notes.map((note) => <T key={note} variant="caption" color="textTertiary">{note}</T>)}
                    </View>
                  ))}
                </View>
              ))}
              {v.notCounted.length > 0 && <T variant="caption" color="textTertiary" testID="low-point-not-counted">{tr(`Listed but not counted before then: ${v.notCounted.map((x) => x.label).join(', ')}.`, `En la lista pero no contados antes de esa fecha: ${v.notCounted.map((x) => x.label).join(', ')}.`)}</T>}
            </View>
          )}</Unfold>
          {v.notes.map((note) => <T key={note} variant="caption" color="textTertiary" testID="low-point-note">{note}</T>)}
          </>}</Unfold>
        </>
      )}
    </View>
  );
}
