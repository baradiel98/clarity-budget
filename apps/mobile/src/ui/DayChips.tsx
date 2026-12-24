import { getLocale, tr } from '@clarity/shared';
import { ScrollView } from 'react-native';
import { Chip } from './Chip';

/** Phase 10M: a day of the month (1–28, or the last day), as chips; the chosen one is scrolled into reach. */
export function DayChips({ value, onChange, label, testID, chip: C = Chip }: { value: string; onChange: (v: string) => void; label: string; testID?: string; /** Phase 45: setup draws its own chips. */ chip?: typeof Chip }) {
  const days = [...Array.from({ length: 28 }, (_, i) => String(i + 1)), 'last'];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel={label} testID={testID}>
      {days.map((d) => <C key={d} label={d === 'last' ? tr('Last day', 'Último día') : ordinal(Number(d))} on={value === d} onPress={() => onChange(d)} />)}
    </ScrollView>
  );
}

/** "5th"; in Spanish just the number (it said "5th" there too until Phase 45). */
const ordinal = (n: number) => getLocale() === 'es' ? String(n) : `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
