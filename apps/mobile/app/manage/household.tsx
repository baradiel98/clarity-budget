import { tr } from '@clarity/shared';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { addPerson, householdPeople, HOUSEHOLD_UI, removePerson, renamePerson } from '@clarity/data';
import { useSave, useUndo } from '../../src/state/changes';
import { useData, useRun } from '../../src/state/session';
import { Button, LinkButton } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Field, Input } from '../../src/ui/Field';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { useToast } from '../../src/ui/Toast';
import { useTheme } from '../../src/ui/theme';

/** Phase 19b: the people in the household (labels for net worth; budgets and Safe to Spend include everything). */
export default function Household() {
  const data = useData();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const { c } = useTheme();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const people = householdPeople(data);
  const owns = (id: string) => data.accounts.filter((a) => a.ownerId === id).length + data.holdings.filter((h) => h.ownerId === id).length;
  const add = async () => {
    const r = await run((ctx) => addPerson(ctx, name), { undoLabel: tr('Add person', 'Agregar persona') });
    if (!r.ok) return setError(r.errors[0]?.message ?? '');
    setName('');
    setError(null);
  };
  const rename = async () => {
    if (!renaming) return;
    const r = await run((ctx) => renamePerson(ctx, renaming.id, renaming.name), { undoLabel: tr('Rename', 'Cambiar nombre') });
    if (!r.ok) return setError(r.errors[0]?.message ?? '');
    setRenaming(null);
    setError(null);
  };
  const remove = (id: string, who: string) => Alert.alert(HOUSEHOLD_UI.removeConfirm(who), undefined, [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: tr('Remove', 'Quitar'), style: 'destructive', onPress: async () => { const r = await saveNow((ctx) => removePerson(ctx, id), { undoLabel: tr(`Removed ${who}`, `Se quitó a ${who}`) }); if (r.ok) toast({ message: tr(`Removed ${who}`, `Se quitó a ${who}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); } },
  ]);
  return (
    <SubScreen title={HOUSEHOLD_UI.title}>
      <T variant="footnote" color="textSecondary">{HOUSEHOLD_UI.intro}</T>
      <Card testID="household-list">
        {people.length === 0 && <T color="textSecondary" testID="household-empty">{HOUSEHOLD_UI.empty}</T>}
        {people.map((p, i) => {
          const n = owns(p.id);
          return (
            <View key={p.id} testID="household-person" style={{ minHeight: 56, paddingVertical: 8, gap: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
              {renaming?.id === p.id ? (
                <View style={{ gap: 8 }}>
                  <Input value={renaming.name} onChangeText={(t) => setRenaming({ id: p.id, name: t })} autoFocus testID="household-rename" />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button small title={tr('Save', 'Guardar')} onPress={() => void rename()} testID="household-rename-save" />
                    <Button small kind="secondary" title={tr('Cancel', 'Cancelar')} onPress={() => setRenaming(null)} />
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <T>{p.name}</T>
                    <T variant="footnote" color="textTertiary">{n === 0 ? tr('Nothing marked as theirs yet', 'Aún no hay nada marcado como suyo') : tr(`${n} account${n === 1 ? '' : 's'} or asset${n === 1 ? '' : 's'}`, `${n} ${n === 1 ? 'cuenta o activo' : 'cuentas o activos'}`)}</T>
                  </View>
                  <LinkButton title={tr('Rename', 'Cambiar nombre')} accessibilityLabel={tr(`Rename ${p.name}`, `Cambiar nombre de ${p.name}`)} onPress={() => setRenaming({ id: p.id, name: p.name })} />
                  <LinkButton title={tr('Remove', 'Quitar')} color="negative" accessibilityLabel={tr(`Remove ${p.name}`, `Quitar a ${p.name}`)} onPress={() => remove(p.id, p.name)} />
                </View>
              )}
            </View>
          );
        })}
      </Card>
      <Card title={HOUSEHOLD_UI.add}>
        <View style={{ gap: 12 }}>
          <Field label={tr('Name', 'Nombre')} error={error}><Input value={name} onChangeText={(t) => { setName(t); setError(null); }} placeholder={HOUSEHOLD_UI.placeholder} testID="household-name" /></Field>
          <Button small title={HOUSEHOLD_UI.add} onPress={() => void add()} testID="household-add" />
        </View>
      </Card>
    </SubScreen>
  );
}
