import { FORM_CHANGED, formFieldText, type FormKey } from '@clarity/data';
import { View } from 'react-native';
import { useData } from '../state/session';
import { Button } from './Button';
import { T } from './Text';
import { useTheme } from './theme';

interface Sync { decide: (k: never, theirs: boolean) => void; updated: PropertyKey[]; conflicts: PropertyKey[]; base: object | null; mine: object }

/** Phase 13A: what was changed elsewhere in the record this form is editing, and the choice where both changed one field (useFormSync). */
export function FormChanges({ sync }: { sync: Sync }) {
  const data = useData();
  const { c } = useTheme();
  if (!sync.updated.length && !sync.conflicts.length) return null;
  const text = (k: PropertyKey, from: object | null) => formFieldText(data, k as FormKey, (from as Record<PropertyKey, unknown> | null)?.[k]);
  return (
    <View style={{ gap: 8, backgroundColor: c.surfaceMuted, borderRadius: 12, padding: 12 }} accessibilityLiveRegion="polite" testID="form-changes">
      <T variant="headline">{FORM_CHANGED.title}</T>
      {sync.updated.length > 0 && <T>{FORM_CHANGED.updated(sync.updated.map((k) => text(k, sync.base).label))}</T>}
      {sync.conflicts.map((k) => {
        const theirs = text(k, sync.base);
        const mine = text(k, sync.mine);
        return (
          <View key={String(k)} style={{ gap: 8 }} testID={`form-conflict-${String(k)}`}>
            <T color="warning">{FORM_CHANGED.both(theirs.label, theirs.text, mine.text)}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button small kind="secondary" title={FORM_CHANGED.use(theirs.text)} onPress={() => sync.decide(k as never, true)} />
              <Button small kind="secondary" title={FORM_CHANGED.keep(mine.text)} onPress={() => sync.decide(k as never, false)} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
