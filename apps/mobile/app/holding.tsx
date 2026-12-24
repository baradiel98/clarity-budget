import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closeHolding, createHolding, deleteHolding, NET_WORTH_UI as UI, removeHoldingValue, renameHolding, setHoldingOwner, setHoldingValue } from '@clarity/data';
import { OwnerChips, ownerValue } from '../src/ui/OwnerChips';
import { centsToDecimalString, formatShortDate, HOLDING_ASSET_KINDS, HOLDING_DEBT_KINDS, HOLDING_KIND_LABEL, isDebtKind, parseAmountDetailed, type Holding, type HoldingKind, tr } from '@clarity/shared';
import { useSave, useUndo } from '../src/state/changes';
import { useData, useRun, useSession } from '../src/state/session';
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
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'android'} style={{ flex: 1 }}>{/* an iPhone makes room by itself */}
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32, gap: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {id && !h ? <T color="textSecondary">{tr('This item was removed.', 'Este elemento se quitó.')}</T> : h ? <Update h={h} /> : <Add defaultOwner={ownerValue(data, owner)} />}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Header({ title }: { title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <T variant="title2" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
      <LinkButton title={tr('Cancel', 'Cancelar')} onPress={() => router.back()} />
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
    const r = await run((ctx) => createHolding(ctx, { name, kind, valueCents: p.cents, date, ownerId: owner || null }), { undoLabel: debt ? tr('Add debt', 'Agregar deuda') : tr('Add asset', 'Agregar activo') });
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
      <Field label={tr('What is it?', '¿Qué es?')}>
        <View style={{ gap: 10 }} testID="nw-kind">{kinds(UI.ownGroup, HOLDING_ASSET_KINDS)}{kinds(UI.oweGroup, HOLDING_DEBT_KINDS)}</View>
      </Field>
      <Field label={tr('Name', 'Nombre')} error={errors.name}><Input value={name} onChangeText={(t) => { setName(t); setErrors({}); }} placeholder={UI.placeholder[kind]} testID="nw-name" /></Field>
      <Field label={UI.valueLabel(debt)} hint={UI.valueHint(debt)} error={errors.value}>
        <Input value={value} onChangeText={(t) => { setValue(t); setErrors({}); }} keyboardType="decimal-pad" placeholder="0.00" testID="nw-value" />
        <AmountNote text={value} currency={cur} />
      </Field>
      <Field label={tr('As of', 'Al')} hint={UI.dateHint} error={errors.date}><DateField label={tr('As of', 'Al')} value={date} onChange={setDate} maximum={today} testID="nw-date" /></Field>
      <OwnerChips data={data} value={owner} onChange={setOwner} testID="nw-owner" />
      <T variant="footnote" color="textSecondary">{UI.addCallout}</T>
      {(errors.form ?? errors.stale) && <T color="negative" accessibilityRole="alert">{errors.form ?? errors.stale}</T>}
      <Button title={tr('Add', 'Agregar')} onPress={() => void save()} testID="nw-save" />
    </>
  );
}

function Update({ h }: { h: Holding }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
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
    const r = await run((ctx) => setHoldingValue(ctx, h.id, p.cents, date), { undoLabel: tr('Update value', 'Actualizar valor') });
    if (!r.ok) setError(r.errors[0]?.message ?? tr('Could not save', 'No se pudo guardar'));
    else router.back();
  };
  const rename = async () => {
    if (renaming === null) return;
    const r = await run((ctx) => renameHolding(ctx, h.id, renaming), { undoLabel: tr('Rename', 'Cambiar nombre') });
    if (!r.ok) setError(r.errors[0]?.message ?? tr('Could not rename', 'No se pudo cambiar el nombre'));
    else setRenaming(null);
  };
  const close = () => Alert.alert(UI.closeConfirm(h.name, debt), undefined, [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: UI.closeAction(debt), onPress: async () => { const r = await run((ctx) => closeHolding(ctx, h.id), { undoLabel: UI.closeAction(debt) }); if (r.ok) { toast({ message: `${UI.closeAction(debt)}: ${h.name}`, action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); router.back(); } else setError(r.errors[0]?.message ?? tr('Could not save', 'No se pudo guardar')); } },
  ]);
  const remove = () => Alert.alert(UI.removeConfirm(h.name), undefined, [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: tr('Remove', 'Quitar'), style: 'destructive', onPress: async () => { const r = await saveNow((ctx) => deleteHolding(ctx, h.id), { undoLabel: tr(`Removed ${h.name}`, `Se quitó ${h.name}`) }); if (r.ok) { toast({ message: tr(`Removed ${h.name}`, `Se quitó ${h.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); router.back(); } } },
  ]);
  return (
    <>
      <Header title={tr(`Update ${h.name}`, `Actualizar ${h.name}`)} />
      <Field label={UI.updateLabel(debt)} error={error}>
        <Input value={value} onChangeText={(t) => { setValue(t); setError(null); }} keyboardType="decimal-pad" autoFocus testID="nw-update-value" />
        <AmountNote text={value} currency={cur} />
      </Field>
      <Field label={tr('As of', 'Al')}><DateField label={tr('As of', 'Al')} value={date} onChange={setDate} maximum={today} /></Field>
      <Button title={tr('Save', 'Guardar')} onPress={() => void save()} testID="nw-value-save" />
      <OwnerChips data={data} value={ownerValue(data, h.ownerId)} onChange={(o) => void saveNow((ctx) => setHoldingOwner(ctx, h.id, o || null), { undoLabel: tr('Change owner', 'Cambiar propietario') })} testID="nw-owner" />
      <View testID="nw-history">
        <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold, marginBottom: 4 }}>{tr('History', 'Historial')}</T>
        {[...h.values].reverse().map((x, i) => (
          <View key={x.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
            <T style={{ flex: 1 }}>{formatShortDate(x.date)}{x.date.slice(0, 4) !== today.slice(0, 4) ? `, ${x.date.slice(0, 4)}` : ''}</T>
            <Money cents={x.cents} currency={cur} />
            {h.values.length > 1 && <LinkButton title={tr('Remove', 'Quitar')} color="negative" accessibilityLabel={tr(`Remove the value from ${formatShortDate(x.date)}`, `Quitar el valor del ${formatShortDate(x.date)}`)} onPress={() => void saveNow((ctx) => removeHoldingValue(ctx, h.id, x.date), { undoLabel: tr('Remove value', 'Quitar valor') })} />}
          </View>
        ))}
      </View>
      {renaming !== null ? (
        <Field label={tr('Name', 'Nombre')}>
          <Input value={renaming} onChangeText={setRenaming} autoFocus testID="nw-rename" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small title={tr('Save name', 'Guardar nombre')} onPress={() => void rename()} testID="nw-rename-save" />
            <Button small kind="secondary" title={tr('Cancel', 'Cancelar')} onPress={() => setRenaming(null)} />
          </View>
        </Field>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button small kind="secondary" title={tr('Rename', 'Cambiar nombre')} onPress={() => setRenaming(h.name)} testID="nw-rename-open" />
          <Button small kind="secondary" title={UI.closeAction(debt)} onPress={close} testID="nw-close" />
          <Button small kind="secondary" title={tr('Remove', 'Quitar')} onPress={remove} testID="nw-remove" />
        </View>
      )}
    </>
  );
}
