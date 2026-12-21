import { View } from 'react-native';
import { weekdayShort, type ISODate } from '@clarity/shared';
import { T } from './Text';

/** Phase 23: a row's day, a small weekday over its number (the web's .nx-day). Decorative: the row's label says the date. */
export function DayBlock({ date }: { date: ISODate }) {
  return (
    <View style={{ width: 38, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="day-block">
      <T maxFontSizeMultiplier={1.2} color="textSecondary" style={{ fontSize: 13, lineHeight: 16 }}>{weekdayShort(date)}</T>
      <T maxFontSizeMultiplier={1.2} num style={{ fontSize: 20, lineHeight: 24, fontFamily: 'Inter_700Bold' }}>{Number(date.slice(8))}</T>
    </View>
  );
}
