import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { formatWeekdayDate, toISO, type ISODate } from '@clarity/shared';
import { T } from './Text';
import { radius, useTheme } from './theme';

/** The phone's own date picker: a calendar on iPhone, a dialog on Android (which closes itself: `onClose`). Converts to/from ISO calendar dates without time-zone math. */
export function DayPicker({ value, onChange, minimum, maximum, onClose }: { value: ISODate; onChange: (d: ISODate) => void; minimum?: ISODate | undefined; maximum?: ISODate | undefined; onClose: () => void }) {
  const { scheme } = useTheme();
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const asDate = new Date(y, m - 1, d, 12);
  const at = (iso: ISODate) => { const [a, b, e] = iso.split('-').map(Number) as [number, number, number]; return new Date(a, b - 1, e, 12); };
  const min = minimum ? at(minimum) : undefined;
  const max = maximum ? at(maximum) : undefined;
  return (
    <DateTimePicker
      value={asDate}
      mode="date"
      display={Platform.OS === 'ios' ? 'inline' : 'default'}
      themeVariant={scheme}
      {...(min ? { minimumDate: min } : {})}
      {...(max ? { maximumDate: max } : {})}
      onChange={(e, date) => {
        if (Platform.OS === 'android') onClose();
        if (e.type === 'set' && date) onChange(toISO(date.getFullYear(), date.getMonth() + 1, date.getDate()));
      }}
    />
  );
}

/** A date to choose: the day on a button, its picker under it. */
export function DateField({ value, onChange, minimum, maximum, label, testID, startOpen = false }: { startOpen?: boolean; value: ISODate; onChange: (d: ISODate) => void; minimum?: ISODate; maximum?: ISODate; label: string; testID?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(startOpen);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${formatWeekdayDate(value)}`} testID={testID} onPress={() => setOpen(!open)} style={{ minHeight: 48, borderRadius: radius.control, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
        <T>{formatWeekdayDate(value)}</T>
      </Pressable>
      {open && <DayPicker value={value} onChange={onChange} minimum={minimum} maximum={maximum} onClose={() => setOpen(false)} />}
    </View>
  );
}
