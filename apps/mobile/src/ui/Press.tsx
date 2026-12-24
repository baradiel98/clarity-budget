import { useRef } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { EASE_OUT, stillNow } from './motion';

const Moving = Animated.createAnimatedComponent(Pressable);

/**
 * Phase 55: a button that gives a little under the finger and comes back, instead of jumping between two sizes (the web's
 * `:active`). It starts from where it is, so quick taps never restart it; under Reduce Motion it changes at once.
 */
export function Press({ to = 0.98, dim = 1, style, onPressIn, onPressOut, children, ...rest }: Omit<PressableProps, 'style' | 'children'> & { /** Its size while held. */ to?: number; /** Its opacity while held. */ dim?: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  const go = (toValue: number, duration: number) => { if (stillNow()) v.setValue(toValue); else Animated.timing(v, { toValue, duration, easing: EASE_OUT, useNativeDriver: true }).start(); };
  const between = (held: number) => v.interpolate({ inputRange: [0, 1], outputRange: [1, held] });
  return (
    <Moving {...rest} onPressIn={(e) => { go(1, 120); onPressIn?.(e); }} onPressOut={(e) => { go(0, 220); onPressOut?.(e); }}
      style={[style, { transform: [{ scale: between(to) }] }, dim < 1 && !rest.disabled && { opacity: between(dim) }]}>
      {children}
    </Moving>
  );
}
