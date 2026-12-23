import Svg, { Path } from 'react-native-svg';
import { NAV_ICONS, NAV_ICON_LINE, NAV_ICON_SOFT, type NavIconName } from '@clarity/design-system';

/** Phase 38: Clarity's own tab icons (drawn in the design-system package, the same ones as on the website). */
export function NavIcon({ name, size = 24, color }: { name: NavIconName; size?: number; color: string }) {
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size} testID={`nav-icon-${name}`}>
      {NAV_ICONS[name].map((s) => s.soft
        ? <Path key="soft" d={s.d} fill={color} opacity={NAV_ICON_SOFT} />
        : <Path key={s.d} d={s.d} fill="none" stroke={color} strokeWidth={NAV_ICON_LINE} strokeLinecap="round" strokeLinejoin="round" />)}
    </Svg>
  );
}
