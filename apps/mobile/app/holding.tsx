import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closeHolding, createHolding, deleteHolding, NET_WORTH_UI as UI, removeHoldingValue, renameHolding, setHoldingOwner, setHoldingValue } from '@clarity/data';
import { OwnerChips, ownerValue } from '../src/ui/OwnerChips';
import { centsToDecimalString, formatShortDate, HOLDING_ASSET_KINDS, HOLDING_DEBT_KINDS, HOLDING_KIND_LABEL, isDebtKind, parseAmountDetailed, type Holding, type HoldingKind } from '@clarity/shared';
import { useData, useRun, useSession, useStore } from '../src/state/session';
import { AmountNote } from '../src/ui/AmountNote';
import { Button, LinkButton } from '../src/ui/Button';
import { Chip } from '../src/ui/Chip';
import { DateField } from '../src/ui/DateField';
import { Field, Input } from '../src/ui/Field';
import { Money } from '../src/ui/Money';
import { T } from '../src/ui/Text';
import { useToast } from '../src/ui/Toast';
import { FONT, useTheme } from '../src/ui/theme';

/**
 * Phase 19a: add an asset or debt (no `id`), or update one (`id`): a new value with its date, the value history, and
 * Rename / Sold or Paid off / Remove. Every change is a shared command, so it can be undone.
 */
export default function HoldingScreen() {
  const { id, owner } = useLocalSearchParams<{ id?: string; owner?: string }>();
  const data = useData();
  const h = id ? data.holdings.find((x) => x.id === id) : undefined;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32, gap: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {id && !h ? <T color="textSecondary">This item was removed.</T> : h ? <Update h={h} /> : <Add defaultOwner={ownerValue(data, owner)} />}
    </ScrollView>
  );
}

function Header({ title }: { title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <T variant="title2" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
      <LinkButton title="Cancel" onPress={() => router.back()} />
    </View>
  );
}

function Add({ defaultOwner }: { defaultOwner: string }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [kind, setKind] = useState<HoldingKind>('home');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today);
  const [owner, setOwner] = useState(defaultOwner);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const debt = isDebtKind(kind);
  const save = async () => {
    const p = parseAmountDetailed(value, cur);
    if (!p.ok) return setErrors({ value: p.message });
    const r = await run((ctx) => createHolding(ctx, { name, kind, valueCents: p.cents, date, ownerId: owner || null }), { undoLabel: debt ? 'Add debt' : 'Add asset' });
    if (!r.ok) setErrors(Object.fromEntries(r.errors.map((e) => [e.field, e.message])));
    else router.back();
  };
  const kinds = (label: string, list: readonly HoldingKind[]) => (
    <View style={{ gap: 6 }}>
      <T variant="caption" color="textTertiary">{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{list.map((k) => <Chip key={k} label={HOLDING_KIND_LABEL[k]} on={k === kind} onPress={() => setKind(k)} />)}</View>
    </View>
  );
  return (
    <>
      <Header title={UI.add} />
      <Field label="What is it?">
        <View style={{ gap: 10 }} testID="nw-kind">{kinds(UI.ownGroup, HOLDING_ASSET_KINDS)}{kinds(UI.oweGroup, HOLDING_DEBT_KINDS)}</View>
      </Field>
      <Field label="Name" error={errors.name}><Input value={name} onChangeText={(t) => { setName(t); setErrors({}); }} placeholder={UI.placeholder[kind]} testID="nw-name" /></Field>
      <Field label={UI.valueLabel(debt)} hint={UI.valueHint(debt)} error={errors.value}>
        <Input value={value} onChangeText={(t) => { setValue(t); setErrors({}); }} keyboardType="decimal-pad" placeholder="0.00" testID="nw-value" />
        <AmountNote text={value} currency={cur} />
      </Field>
      <Field label="As of" hint={UI.dateHint} error={errors.date}><DateField label="As of" value={date} onChange={setDate} maximum={today} testID="nw-date" /></Field>
      <OwnerChips data={data} value={owner} onChange={setOwner} testID="nw-owner" />
      <T variant="footnote" color="textSecondary">{UI.addCallout}</T>
      {errors.form && <T color="negative">{errors.form}</T>}
      <Button title="Add" onPress={() => void save()} testID="nw-save" />
    </>
  );
}

function Update({ h }: { h: Holding }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const { store } = useStore();
  const toast = useToast();
  const { c } = useTheme();
  const cur = h.currency;
  const debt = isDebtKind(h.kind);
  const [value, setValue] = useState(centsToDecimalString(h.values.at(-1)!.cents, cur));
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const save = async () => {
    const p = parseAmountDetailed(value, cur);
    if (!p.ok) return setError(p.message);
    const r = await run((ctx) => setHoldingValue(ctx, h.id, p.cents, date), { undoLabel: 'Update value' });
    if (!r.ok) setError(r.errors[0]?.message ?? 'Could not save');
    else router.back();
  };
  const rename = async () => {
    if (renaming === null) return;
    const r = await run((ctx) => renameHolding(ctx, h.id, renaming), { undoLabel: 'Rename' });
    if (!r.ok) setError(r.errors[0]?.message ?? 'Could not rename');
    else setRenaming(null);
  };
  const close = () => Alert.alert(UI.closeConfirm(h.name, debt), undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: UI.closeAction(debt), onPress: async () => { const r = await run((ctx) => closeHolding(ctx, h.id), { undoLabel: UI.closeAction(debt) }); if (r.ok) { toast({ message: `${UI.closeAction(debt)}: ${h.name}`, action: { label: 'Undo', run: () => void store.undo() } }); router.back(); } else setError(r.errors[0]?.message ?? 'Could not save'); } },
  ]);
  const remove = () => Alert.alert(UI.removeConfirm(h.name), undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { const r = await run((ctx) => deleteHolding(ctx, h.id), { undoLabel: `Removed ${h.name}` }); if (r.ok) { toast({ message: `Removed ${h.name}`, action: { label: 'Undo', run: () => void store.undo() } }); router.back(); } } },
  ]);
  return (
    <>
      <Header title={`Update ${h.name}`} />
      <Field label={UI.updateLabel(debt)} error={error}>
        <Input value={value} onChangeText={(t) => { setValue(t); setError(null); }} keyboardType="decimal-pad" autoFocus testID="nw-update-value" />
        <AmountNote text={value} currency={cur} />
      </Field>
      <Field label="As of"><DateField label="As of" value={date} onChange={setDate} maximum={today} /></Field>
      <Button title="Save" onPress={() => void save()} testID="nw-value-save" />
      <OwnerChips data={data} value={ownerValue(data, h.ownerId)} onChange={(o) => void run((ctx) => setHoldingOwner(ctx, h.id, o || null), { undoLabel: 'Change owner' })} testID="nw-owner" />
      <View testID="nw-history">
        <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold, marginBottom: 4 }}>History</T>
        {[...h.values].reverse().map((x, i) => (
          <View key={x.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
            <T style={{ flex: 1 }}>{formatShortDate(x.date)}{x.date.slice(0, 4) !== today.slice(0, 4) ? `, ${x.date.slice(0, 4)}` : ''}</T>
            <Money cents={x.cents} currency={cur} />
            {h.values.length > 1 && <LinkButton title="Remove" color="negative" accessibilityLabel={`Remove the value from ${formatShortDate(x.date)}`} onPress={() => void run((ctx) => removeHoldingValue(ctx, h.id, x.date), { undoLabel: 'Remove value' })} />}
          </View>
        ))}
      </View>
      {renaming !== null ? (
        <Field label="Name">
          <Input value={renaming} onChangeText={setRenaming} autoFocus testID="nw-rename" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small title="Save name" onPress={() => void rename()} testID="nw-rename-save" />
            <Button small kind="secondary" title="Cancel" onPress={() => setRenaming(null)} />
          </View>
        </Field>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button small kind="secondary" title="Rename" onPress={() => setRenaming(h.name)} testID="nw-rename-open" />
          <Button small kind="secondary" title={UI.closeAction(debt)} onPress={close} testID="nw-close" />
          <Button small kind="secondary" title="Remove" onPress={remove} testID="nw-remove" />
        </View>
      )}
    </>
  );
}
