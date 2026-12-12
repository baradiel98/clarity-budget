import { tr } from '@clarity/shared';
import { ScrollView } from 'react-native';
import { Chip } from './Chip';

/** Phase 10M: a day of the month (1–28, or the last day), as chips; the chosen one is scrolled into reach. */
export function DayChips({ value, onChange, label, testID }: { value: string; onChange: (v: string) => void; label: string; testID?: string }) {
  const days = [...Array.from({ length: 28 }, (_, i) => String(i + 1)), 'last'];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel={label} testID={testID}>
      {days.map((d) => <Chip key={d} label={d === 'last' ? tr('Last day', 'Último día') : ordinal(Number(d))} on={value === d} onPress={() => onChange(d)} />)}
    </ScrollView>
  );
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
