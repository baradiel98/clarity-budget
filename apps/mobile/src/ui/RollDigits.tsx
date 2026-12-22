import { Animated, View } from 'react-native';
import { useFollow } from './motion';
import { T } from './Text';

const H = 24;
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const FACE = { fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: H } as const;

function Digit({ d, color }: { d: number; color: 'text' | 'negative' }) {
  const y = useFollow(d, { native: true, duration: 450 });
  return (
    <View style={{ height: H, overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateY: y.interpolate({ inputRange: [0, 9], outputRange: [0, -9 * H] }) }] }}>
        {DIGITS.map((n) => <T key={n} num color={color} maxFontSizeMultiplier={1} style={FACE}>{n}</T>)}
      </Animated.View>
    </View>
  );
}

/** Phase 27 (the web's ui/RollDigits.tsx): an amount whose digits turn like a counter as the sun moves. Decorative: the slider says the exact amount. */
export function RollDigits({ text, color = 'text' }: { text: string; color?: 'text' | 'negative' }) {
  const chars = [...text];
  return (
    <View style={{ flexDirection: 'row' }}>
      {chars.map((ch, i) => /\d/.test(ch) ? <Digit key={chars.length - i} d={Number(ch)} color={color} /> : <T key={chars.length - i} color={color} maxFontSizeMultiplier={1} style={FACE}>{ch}</T>)}
    </View>
  );
}
