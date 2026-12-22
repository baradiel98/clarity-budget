import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useFollow } from './motion';
import { T } from './Text';
import { FONT, radius, useTheme } from './theme';

export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: readonly { value: V; label: string }[]; onChange: (v: V) => void; label: string }) {
  const { c, well } = useTheme();
  // Phase 31 (as the web's Highlight): once the options are measured, the lit one is a panel that slides between them
  const [at, setAt] = useState<Record<string, { x: number; w: number }>>({});
  const spot = at[value];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', backgroundColor: well, borderRadius: radius.control, padding: 3, gap: 2 }}>
      {spot && <Thumb x={spot.x} w={spot.w} />}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onLayout={(e) => { const { x, width: w } = e.nativeEvent.layout; setAt((m) => (m[o.value]?.x === x && m[o.value]?.w === w ? m : { ...m, [o.value]: { x, w } })); }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => {
              void Haptics.selectionAsync();
              onChange(o.value);
            }}
            // Phase 4B.5: each option is at least as wide as its label ("This month" was cut to "This mo…" at 360pt); spare width is shared
            style={{ flexGrow: 1, flexShrink: 0, flexBasis: 'auto', minHeight: 36, borderRadius: radius.control - 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: on && !spot ? c.surface : 'transparent', borderWidth: 1, borderColor: on && !spot ? c.border : 'transparent' }}
          >
            <T variant="footnote" color={on ? 'text' : 'textSecondary'} style={{ fontFamily: FONT.semibold }} numberOfLines={1}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function Thumb({ x, w }: { x: number; w: number }) {
  const { c } = useTheme();
  const left = useFollow(x, { native: false, duration: 260 }), width = useFollow(w, { native: false, duration: 260 });
  return <Animated.View testID="segment-thumb" pointerEvents="none" style={{ position: 'absolute', top: 3, bottom: 3, left, width, borderRadius: radius.control - 2, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }} />;
}
