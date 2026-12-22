import { ChevronRight } from 'lucide-react-native';
import { useMemo } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { WEEK_UI, weekDetail, type WeekBucket } from '@clarity/data';
import { formatCents, formatShortDate, tr, type ISODate, type WorkspaceData } from '@clarity/shared';
import { useCategoryColors } from '../ui/CatCircle';
import { CategoryIcon } from '../ui/icons';
import { useDrawIn } from '../ui/motion';
import { T } from '../ui/Text';
import { FONT, mixHex, useTheme } from '../ui/theme';
import { Arrive } from '../ui/Unfold';

const TEXT = { fontSize: 15, lineHeight: 20 } as const;

/** Phase 31 (the web's features/WeekCard.tsx): what made up a week of spending: the categories, adding up to its bar, and the largest purchases. */
export function WeekCard({ data, today, week, onOpen }: { data: WorkspaceData; today: ISODate; week: WeekBucket; /** Opens a purchase in the Edit form. */ onOpen: (transactionId: string) => void }) {
  const { c, scheme } = useTheme();
  const cur = data.settings.baseCurrency;
  const d = useMemo(() => weekDetail(data, today, week), [data, today, week]);
  const colors = useCategoryColors(data.categories);
  const max = Math.max(1, ...d.categories.map((x) => x.cents));
  const against = WEEK_UI.against(d, cur);
  const n = d.categories.length + (d.restCount > 0 ? 1 : 0);
  return (
    <View testID="week-card" style={{ gap: 14, paddingTop: 14, paddingBottom: 4 }}>
      {against !== '' && <Arrive><T testID="week-against" color="textSecondary" num style={TEXT}>{against}</T></Arrive>}
      <View style={{ gap: 10 }}>
        {d.categories.map((x, i) => {
          const tint = (x.id && colors.get(x.id)) || c.textTertiary;
          return (
            <Arrive key={x.id ?? 'none'} index={i + 1}>
              <View testID="week-category" accessible accessibilityLabel={`${x.name}, ${formatCents(x.cents, cur)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: mixHex(tint, c.surface, scheme === 'dark' ? 0.22 : 0.16) }}><CategoryIcon name={x.icon} size={15} color={tint} /></View>
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={{ flexDirection: 'row', gap: 10 }}><T style={[TEXT, { flex: 1 }]}>{x.name}</T><T num style={[TEXT, { fontFamily: FONT.semibold }]}>{formatCents(x.cents, cur)}</T></View>
                  <View style={{ height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: c.surfacePressed }}><Fill share={Math.max(0, x.cents) / max} color={tint} index={i} /></View>
                </View>
              </View>
            </Arrive>
          );
        })}
        {d.restCount > 0 && (
          <Arrive index={d.categories.length + 1}>
            <View testID="week-rest" accessible style={{ flexDirection: 'row', gap: 10, marginLeft: 38 }}><T color="textSecondary" style={[TEXT, { flex: 1 }]}>{WEEK_UI.rest(d.restCount)}</T><T num color="textSecondary" style={[TEXT, { fontFamily: FONT.semibold }]}>{formatCents(d.restCents, cur)}</T></View>
          </Arrive>
        )}
      </View>
      {d.refundsCents > 0 && <Arrive index={n + 1}><T variant="footnote" color="textSecondary">{WEEK_UI.refunds(formatCents(d.refundsCents, cur))}</T></Arrive>}
      {d.purchases.length > 0 && (
        <Arrive index={n + 1}>
          <T variant="footnote" color="textSecondary" accessibilityRole="header" style={{ fontFamily: FONT.semibold }}>{WEEK_UI.largest}</T>
          {d.purchases.map((t, i) => {
            const name = t.merchant || tr('Expense', 'Gasto');
            return (
              <Pressable key={t.id} testID="week-purchase" accessibilityRole="button" accessibilityLabel={`${name}, ${formatShortDate(t.date)}, ${formatCents(-t.amountCents, cur)}`}
                onPress={() => onOpen(t.id)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 4, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                <T style={[TEXT, { flex: 1 }]}>{name} <T variant="footnote" color="textSecondary">{formatShortDate(t.date)}</T></T>
                <T num style={[TEXT, { fontFamily: FONT.semibold }]}>{formatCents(-t.amountCents, cur)}</T>
                <ChevronRight size={16} color={c.textTertiary} />
              </Pressable>
            );
          })}
        </Arrive>
      )}
    </View>
  );
}

function Fill({ share, color, index }: { share: number; color: string; index: number }) {
  const grow = useDrawIn({ delay: 140 + index * 45, duration: 600, native: true });
  return <Animated.View testID="week-fill" style={{ width: `${share * 100}%`, height: 5, borderRadius: 3, backgroundColor: color, transformOrigin: 'left', transform: [{ scaleX: grow }] }} />;
}
