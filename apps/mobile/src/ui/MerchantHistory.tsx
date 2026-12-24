import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { merchantHistory } from '@clarity/data';
import { formatMonthYear, formatWeekdayDate, type WorkspaceData, tr } from '@clarity/shared';
import { LinkButton } from './Button';
import { Money } from './Money';
import { T } from './Text';
import { useTheme } from './theme';
import { Unfold } from './Unfold';

const SHOWN = 3;

/**
 * Phase 12D (owner-approved combined design), the native twin of the web MerchantHistory: in Edit, this merchant's
 * recorded history by month (same currency), newest first; three months, the rest on request.
 */
export function MerchantHistory({ data, txId, today, plain }: { data: WorkspaceData; txId: string; today: string; /** Inside a pane, under a line that already names it. */ plain?: boolean }) {
  const { c } = useTheme();
  const h = useMemo(() => merchantHistory(data, txId, today), [data, txId, today]);
  const [all, setAll] = useState(false);
  if (!h || h.months.length === 0) return null;
  const accountName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const month = (m: (typeof h.months)[number], i: number) => (
    <View key={m.month} testID="merchant-month" style={{ paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <T style={{ fontFamily: 'Inter_700Bold' }}>{formatMonthYear(`${m.month}-01`)}{m.month === today.slice(0, 7) ? tr(' so far', ' hasta ahora') : ''}</T>
        <Money cents={m.totalCents} currency={h.currency} style={{ fontFamily: 'Inter_700Bold' }} />
      </View>
      {m.rows.map((t) => (
        <View key={t.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingTop: 2 }}>
          <T variant="footnote" color="textSecondary" style={{ flexShrink: 1 }}>{formatWeekdayDate(t.date)} · {accountName(t.accountId)}</T>
          <Money cents={t.amountCents} currency={h.currency} variant="footnote" color="textSecondary" />
        </View>
      ))}
    </View>
  );
  return (
    <View testID="merchant-history" style={plain ? { gap: 4, paddingHorizontal: 18, paddingBottom: 14 } : { gap: 4, backgroundColor: c.surface, borderRadius: 14, padding: 14 }}>
      {!plain && <T variant="footnote" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Inter_700Bold' }}>{tr(`${h.merchant}, recorded · by month`, `${h.merchant}, registrado · por mes`)}</T>}
      {h.months.slice(0, SHOWN).map(month)}
      <Unfold open={all} gap={4} style={{ gap: 4 }}>{() => h.months.slice(SHOWN).map((m, i) => month(m, i + SHOWN))}</Unfold>
      {h.months.length > SHOWN && <LinkButton title={all ? tr('Show fewer', 'Mostrar menos') : tr(`Show ${h.months.length - SHOWN} earlier month${h.months.length - SHOWN === 1 ? '' : 's'}`, `Mostrar ${h.months.length - SHOWN} ${h.months.length - SHOWN === 1 ? 'mes anterior' : 'meses anteriores'}`)} onPress={() => setAll((v) => !v)} />}
      {h.otherCurrencyCount > 0 && <T variant="footnote" color="textSecondary">{tr(`${h.otherCurrencyCount} more in accounts of another currency, not added in.`, `${h.otherCurrencyCount} más en cuentas de otra moneda, no sumados.`)}</T>}
    </View>
  );
}
