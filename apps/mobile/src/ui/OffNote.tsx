import { T } from './Text';

/** Phase 65 (review L16): why the control beside it is off. With `keep`, its line stays (empty) once the control works, so nothing jumps while someone types. */
export function OffNote({ on, keep, testID, align, children }: { on: boolean; keep?: boolean; testID: string; align?: 'center' | 'right'; children: string }) {
  if (!on && !keep) return null;
  return <T variant="footnote" {...(on ? { testID } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const })} style={{ opacity: on ? 1 : 0, ...(align ? { textAlign: align } : {}) }}>{children}</T>;
}
