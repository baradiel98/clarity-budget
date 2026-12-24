import { router } from 'expo-router';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Landmark } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { HOUSEHOLD_UI, NET_WORTH_UI as UI, netWorthChangeLine, netWorthDirection, netWorthView, ownerFilters, restoreHolding, deleteHolding, type NetWorthGroup, type NetWorthPoint, type OwnerFilter } from '@clarity/data';
import { Chip } from '../src/ui/Chip';
import { DESTINATIONS, formatCents, formatShortDate, HOLDING_KIND_LABEL, tr } from '@clarity/shared';
import { useSave, useUndo } from '../src/state/changes';
import { useData, useSession } from '../src/state/session';
import { Button, LinkButton } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { IconBubble } from '../src/ui/ListRow';
import { Money, Settle } from '../src/ui/Money';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { useToast } from '../src/ui/Toast';
import { FONT, mixHex, useTheme } from '../src/ui/theme';
import { Unfold } from '../src/ui/Unfold';

/**
 * Phase 19a (owner: "Start with net worth"): the web's Net worth page on the phone. Every figure is the shared
 * `netWorthView`; every word is `NET_WORTH_UI`. Adding and updating happen in the `holding` modal. Nothing here
 * changes Safe to Spend.
 */
export default function NetWorthScreen() {
  const data = useData();
  const { today } = useSession();
  // Phase 19b: whose net worth (offered once someone is in the household)
  const filters = useMemo(() => ownerFilters(data), [data]);
  const [picked, setPicked] = useState<OwnerFilter>('all');
  const owner: OwnerFilter = filters.some((f) => f.value === picked) ? picked : 'all';
  const ownerLabel = filters.find((f) => f.value === owner)?.label;
  const v = useMemo(() => netWorthView(data, today, owner), [data, today, owner]);
  const cur = v.currency;
  const [showClosed, setShowClosed] = useState(false);
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const add = () => router.push(owner === 'all' || owner === 'shared' ? ('/holding' as never) : ({ pathname: '/holding', params: { owner } } as never));
  const edit = (id: string) => router.push({ pathname: '/holding', params: { id } } as never);
  const remove = (id: string, name: string) => Alert.alert(UI.removeConfirm(name), undefined, [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: tr('Remove', 'Quitar'), style: 'destructive', onPress: async () => { const r = await saveNow((ctx) => deleteHolding(ctx, id), { undoLabel: tr(`Removed ${name}`, `Se quitó ${name}`) }); if (r.ok) toast({ message: tr(`Removed ${name}`, `Se quitó ${name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); } },
  ]);

  return (
    <SubScreen title={DESTINATIONS.netWorth.title} backLabel={null}>
      {filters.length > 0 && (
        <View style={{ gap: 6 }} testID="nw-filter" accessibilityLabel={HOUSEHOLD_UI.filterLabel}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {filters.map((f) => <Chip key={f.value} label={f.label} on={f.value === owner} onPress={() => setPicked(f.value)} />)}
          </View>
          {owner !== 'all' && <T variant="footnote" color="textSecondary" testID="nw-filter-note">{HOUSEHOLD_UI.filteredNote(ownerLabel!)}</T>}
        </View>
      )}
      <Card testID="nw-hero">
        <T variant="callout" color="textTertiary" testID="nw-whose">{owner === 'all' ? tr('Net worth', 'Patrimonio neto') : tr(`Net worth · ${ownerLabel}`, `Patrimonio neto · ${ownerLabel}`)}</T>
        <Settle on={v.netCents}><Money cents={v.netCents} currency={cur} variant="hero" splitCents testID="nw-total" numberOfLines={1} adjustsFontSizeToFit /></Settle>
        <ChangeChip v={v} />
        {v.trend.points.length > 1 && <Chart points={v.trend.points} currency={cur} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, columnGap: 20, marginTop: 12 }}>
          <Figure k={tr('You own', 'Lo que tienes')} cents={v.assetsCents} cur={cur} testID="nw-assets" />
          <Figure k={tr('You owe', 'Lo que debes')} cents={v.debtsCents} cur={cur} testID="nw-debts" />
          <Figure k={tr('Cash minus card debt', 'Efectivo menos deuda de tarjetas')} cents={v.liquidCents} cur={cur} testID="nw-liquid" />
        </View>
      </Card>
      <Button title={UI.add} onPress={add} testID="nw-add" />
      {v.otherCurrency.length > 0 && <T variant="footnote" color="textSecondary" testID="currency-note">{UI.currencyNote(v.otherCurrency)}</T>}
      {v.empty ? (
        <Card testID="nw-empty">
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
            <IconBubble><Landmark size={20} /></IconBubble>
            <T variant="headline">{UI.emptyTitle}</T>
            <T color="textSecondary" style={{ textAlign: 'center' }}>{UI.emptyBody}</T>
          </View>
        </Card>
      ) : (
        <>
          <Side title={tr('What you own', 'Lo que tienes')} testID="nw-own" total={v.assetsCents} groups={v.groups.filter((g) => g.side === 'asset')} cur={cur} today={today} onUpdate={edit} showOwner={owner === 'all'} />
          <Side title={tr('What you owe', 'Lo que debes')} testID="nw-owe" total={v.debtsCents} groups={v.groups.filter((g) => g.side === 'debt')} cur={cur} today={today} onUpdate={edit} showOwner={owner === 'all'} />
        </>
      )}
      {v.closed.length > 0 && (
        <Card testID="nw-closed">
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showClosed }} onPress={() => setShowClosed((x) => !x)} style={{ minHeight: 44, justifyContent: 'center' }}>
            <T style={{ fontFamily: FONT.semibold }}>{UI.closedTitle(v.closed.length)}</T>
          </Pressable>
          <Unfold open={showClosed}>{() => v.closed.map((h) => (
            <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 }}>
              <View style={{ flex: 1 }}><T>{h.name}</T><T variant="footnote" color="textTertiary">{HOLDING_KIND_LABEL[h.kind]}</T></View>
              <LinkButton title={tr('Restore', 'Restaurar')} accessibilityLabel={tr(`Restore ${h.name}`, `Restaurar ${h.name}`)} onPress={() => void saveNow((ctx) => restoreHolding(ctx, h.id), { undoLabel: tr('Restore', 'Restaurar') })} />
              <LinkButton title={tr('Remove', 'Quitar')} color="negative" accessibilityLabel={tr(`Remove ${h.name}`, `Quitar ${h.name}`)} onPress={() => remove(h.id, h.name)} />
            </View>
          ))}</Unfold>
        </Card>
      )}
      <T variant="footnote" color="textTertiary" testID="nw-note">{UI.note}</T>
    </SubScreen>
  );
}

function Figure({ k, cents, cur, testID }: { k: string; cents: number; cur: string; testID: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="footnote" color="textTertiary">{k}</T>
      <Money cents={cents} currency={cur} testID={testID} style={{ fontFamily: FONT.semibold }} />
    </View>
  );
}

function Side({ title, testID, total, groups, cur, today, onUpdate, showOwner }: { title: string; testID: string; total: number; groups: NetWorthGroup[]; cur: string; today: string; onUpdate: (id: string) => void; showOwner: boolean }) {
  const { c } = useTheme();
  return (
    <Card title={title} right={<Money cents={total} currency={cur} style={{ fontFamily: FONT.semibold }} />} testID={testID}>
      {groups.length === 0 && <T color="textSecondary">{tr('Nothing yet.', 'Aún no hay nada.')}</T>}
      {groups.map((g) => (
        <View key={g.key} testID={`nw-group-${g.key}`} style={{ marginTop: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: c.border }}>
            <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }}>{g.label}</T>
            <Money cents={g.cents} currency={cur} variant="footnote" color="textSecondary" />
          </View>
          {g.items.map((it) => {
            const holding = it.source === 'holding';
            const body = (
              <>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T numberOfLines={1} style={{ flexShrink: 1 }}>{it.name}</T>{it.archived && <Badge label={tr('Archived', 'Archivado')} />}</View>
                  <T variant="footnote" color={it.stale ? 'warning' : 'textTertiary'}>{holding ? UI.asOf(it.asOf!, today, !!it.stale) : tr('Account balance', 'Saldo de la cuenta')}{showOwner && it.owner ? ` · ${it.owner}` : ''}</T>
                </View>
                <Money cents={it.cents} currency={cur} style={{ fontFamily: FONT.semibold }} />
                {holding && <T color="accent" style={{ fontFamily: FONT.semibold }}>{tr('Update', 'Actualizar')}</T>}
              </>
            );
            const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, minHeight: 56, paddingVertical: 8 };
            return holding
              ? <Pressable key={it.id} testID={`nw-item-${it.id}`} accessibilityRole="button" accessibilityLabel={tr(`Update ${it.name}, ${formatCents(it.cents, cur)}`, `Actualizar ${it.name}, ${formatCents(it.cents, cur)}`)} onPress={() => onUpdate(it.id)} style={({ pressed }) => [style, { opacity: pressed ? 0.6 : 1 }]}>{body}</Pressable>
              : <View key={it.id} testID={`nw-item-${it.id}`} style={style}>{body}</View>;
          })}
        </View>
      ))}
    </Card>
  );
}

/** The same line as the web chart, described in words for screen readers. */
function Chart({ points, currency }: { points: NetWorthPoint[]; currency: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const H = 96, top = 8, bottom = 8, pad = 5;
  const vals = points.map((p) => p.netCents);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.netCents).toFixed(1)}`).join(' ');
  const first = points[0]!, last = points[points.length - 1]!;
  const label = tr(`Net worth from ${formatCents(first.netCents, currency)} on ${formatShortDate(first.date)} to ${formatCents(last.netCents, currency)} today`, `Patrimonio neto de ${formatCents(first.netCents, currency)} el ${formatShortDate(first.date)} a ${formatCents(last.netCents, currency)} hoy`);
  return (
    <View testID="nw-chart" accessible accessibilityRole="image" accessibilityLabel={label} style={{ marginTop: 12 }} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
      <View style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Path d={`${d} L${x(points.length - 1).toFixed(1)} ${H - bottom} L${x(0).toFixed(1)} ${H - bottom} Z`} fill={c.accentSoft} />
            <Path d={d} fill="none" stroke={c.accent} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={x(points.length - 1)} cy={y(last.netCents)} r={4.5} fill={c.surface} stroke={c.accent} strokeWidth={2.5} />
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <T variant="caption" color="textTertiary">{formatShortDate(first.date)}</T>
        <T variant="caption" color="textTertiary">{tr('Today', 'Hoy')}</T>
      </View>
    </View>
  );
}

/**
 * Phase 19e: the change since the trend began, as a chip with an arrow (as on the web). The words carry the meaning;
 * the arrow and colour repeat them. Until there is a trend it stays a plain line. Colours: see boardui.css (.nw-chip).
 */
function ChangeChip({ v }: { v: Parameters<typeof netWorthChangeLine>[0] }) {
  const { c } = useTheme();
  const dir = netWorthDirection(v);
  if (dir === 'none') return <T variant="footnote" color="textSecondary" testID="nw-change">{netWorthChangeLine(v)}</T>;
  const fg = dir === 'up' ? mixHex(c.positive, '#000000', 0.9) : dir === 'down' ? c.negative : c.textSecondary;
  const bg = dir === 'up' ? c.positiveSoft : dir === 'down' ? c.negativeSoft : c.surfaceMuted;
  const Icon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : ArrowRight;
  return (
    <View testID="nw-change-chip" style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingVertical: 4, paddingLeft: 9, paddingRight: 12, borderRadius: 999, backgroundColor: bg }}>
      <Icon size={15} color={fg} strokeWidth={2.4} />
      <T testID="nw-change" style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: fg }}>{netWorthChangeLine(v)}</T>
    </View>
  );
}
