import { Animated } from 'react-native';
import { freshAt } from '@clarity/data';
import { useDrawIn } from './motion';
import { useTheme } from './theme';

/** Phase 31 (the web's `.fresh`): a row that was just saved is lit for a moment, then fades. Nothing under Reduce Motion. */
export function Glow({ id }: { id: string }) {
  const at = freshAt(id);
  return at === undefined ? null : <Light key={at} />;
}
function Light() {
  const { c } = useTheme();
  const v = useDrawIn({ duration: 1800, delay: 350, native: true }); // after the form has slid away
  return <Animated.View testID="tx-glow" pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.accentSoft, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }} />;
}
