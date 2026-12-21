import type { UpcomingItem } from '@clarity/engine';
import { INCOME_STATUS_LABEL, OCCURRENCE_STATUS_LABEL } from '@clarity/shared';
import { Badge } from './Card';
import { T } from './Text';

export function StatusBadge({ u, plain }: { u: Pick<UpcomingItem, 'status' | 'isIncome'>; /** Phase 23: a coloured word beside the amount, no box (Home's Next up). */ plain?: boolean }) {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const tone = u.status === 'overdue' ? (u.isIncome ? 'warn' : 'neg') : u.status === 'estimated' || u.status === 'unknown' ? 'warn' : u.status === 'confirmed' ? 'pos' : 'neutral';
  if (plain) return <T variant="footnote" color={({ warn: 'warning', neg: 'negative', pos: 'positive', neutral: 'textSecondary' } as const)[tone]} style={{ textTransform: 'lowercase' }}>{label}</T>;
  return <Badge label={label} tone={tone} />;
}
