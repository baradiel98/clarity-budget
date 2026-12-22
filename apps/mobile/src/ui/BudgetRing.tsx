import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { CategoryIcon } from './icons';
import { useTheme } from './theme';

const R = 27;
const C = 2 * Math.PI * R;

/** Phase 24 (the web's ui/BudgetRing.tsx): how much of a budget is spent, as a ring in the category's colour around its icon. Decorative: the row says it in words. */
export function BudgetRing({ pct, icon, color, over }: { pct: number; icon: string | undefined; color?: string | undefined; over?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID="budget-ring" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={64} height={64} viewBox="0 0 64 64" style={{ position: 'absolute' }}>
        <Circle cx={32} cy={32} r={R} fill="none" stroke={c.surfacePressed} strokeWidth={5} />
        {pct > 0 && <Circle testID="budget-ring-fill" cx={32} cy={32} r={R} fill="none" stroke={over ? c.negative : color ?? c.accent} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 32 32)" />}
      </Svg>
      <CategoryIcon name={icon} color={color ?? c.textSecondary} size={22} />
    </View>
  );
}
