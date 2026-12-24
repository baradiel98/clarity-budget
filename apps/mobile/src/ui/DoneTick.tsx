import { Animated } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AnimatedCircle, useDrawIn } from './motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const RING = 2 * Math.PI * 10, TICK = 8.5;

/** Phase 55: something is finished: the ring closes, then the tick is drawn (the web's ui/DoneTick.tsx). Decorative: the words beside it say it. */
export function DoneTick({ size, color }: { size: number; color: string }) {
  const ring = useDrawIn({ native: false, duration: 420 }), tick = useDrawIn({ native: false, duration: 240, delay: 320 });
  const left = (v: Animated.Value, length: number) => v.interpolate({ inputRange: [0, 1], outputRange: [length, 0] });
  return (
    <Svg testID="done-tick" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AnimatedCircle cx={12} cy={12} r={10} transform="rotate(-90 12 12)" strokeDasharray={`${RING} ${RING}`} strokeDashoffset={left(ring, RING)} opacity={ring.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, 1, 1] })} />
      <AnimatedPath d="m9 12 2 2 4-4" strokeDasharray={`${TICK} ${TICK}`} strokeDashoffset={left(tick, TICK)} opacity={tick.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, 1, 1] })} />
    </Svg>
  );
}
