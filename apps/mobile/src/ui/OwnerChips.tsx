import { View } from 'react-native';
import { householdPeople, HOUSEHOLD_UI } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { Chip } from './Chip';
import { T } from './Text';

/** Phase 19b: who an account or asset belongs to. '' = Shared. Shown only once someone is in the household. */
export function OwnerChips({ data, value, onChange, testID }: { data: Pick<WorkspaceData, 'people'>; value: string; onChange: (v: string) => void; testID?: string }) {
  if (data.people.length === 0) return null;
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <T variant="footnote" color="textSecondary">{HOUSEHOLD_UI.owner}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {householdPeople(data).map((p) => <Chip key={p.id} label={p.name} on={value === p.id} onPress={() => onChange(p.id)} />)}
        <Chip label={HOUSEHOLD_UI.shared} on={value === ''} onPress={() => onChange('')} />
      </View>
    </View>
  );
}

/** The stored owner as the chips show it: a person still in the household, else '' (Shared). */
export const ownerValue = (data: Pick<WorkspaceData, 'people'>, ownerId: string | undefined) => (ownerId && data.people.some((p) => p.id === ownerId) ? ownerId : '');
