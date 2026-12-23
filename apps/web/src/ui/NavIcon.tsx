import { NAV_ICONS, NAV_ICON_LINE, NAV_ICON_SOFT, type NavIconName } from '@clarity/design-system';

/** Phase 38: Clarity's own tab icons (drawn in the design-system package, the same ones as on the phone app). */
export function NavIcon({ name, size = 24 }: { name: NavIconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={NAV_ICON_LINE} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-nav-icon={name}>
      {NAV_ICONS[name].map((s) => s.soft ? <path key="soft" d={s.d} fill="currentColor" stroke="none" opacity={NAV_ICON_SOFT} /> : <path key={s.d} d={s.d} />)}
    </svg>
  );
}
