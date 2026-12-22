import * as Haptics from 'expo-haptics';
import { Pressable, View } from 'react-native';
import { LOOK_UI, type lookOf } from '@clarity/data';
import { palettes } from '@clarity/design-system';
import { T } from './Text';
import { useTheme } from './theme';

type LookId = ReturnType<typeof lookOf>;
/** Phase 27 (the web's ui/LookPicker.tsx): the six colours, each shown as its own sky. A press applies it at once. */
export function LookPicker({ value, onChange }: { value: LookId; onChange: (v: LookId) => void }) {
  const { c, well } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={LOOK_UI.label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {LOOK_UI.options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} testID={`look-${o.value}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={o.label}
            onPress={() => { void Haptics.selectionAsync(); onChange(o.value); }}
            style={({ pressed }) => ({ flexGrow: 1, flexBasis: '46%', minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: 7, paddingRight: 8, borderRadius: 26, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: well, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 32, height: 32, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', transform: [{ rotate: '30deg' }] }}>
              {palettes[o.value].sky.slice(1).map((s) => <View key={s} style={{ width: 16, height: 16, backgroundColor: s }} />)}
            </View>
            <T style={{ flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 18 }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
