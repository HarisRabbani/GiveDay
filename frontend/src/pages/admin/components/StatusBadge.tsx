import { Badge, type BadgeTone } from '../../../components/ui/Badge';
import { formatEnumLabel } from '../../../lib/utils';

const POSITIVE = new Set(['VERIFIED', 'APPROVED', 'ACTIVE', 'PUBLISHED', 'ACTIONED']);
const ATTENTION = new Set([
  'PENDING_VERIFICATION',
  'PENDING_APPROVAL',
  'CHANGES_REQUESTED',
  'OPEN',
  'INVESTIGATING',
  'NEEDS_RECONFIRMATION',
]);
const NEGATIVE = new Set(['REJECTED', 'SUSPENDED', 'DISABLED', 'REMOVED', 'DISMISSED', 'EXPIRED']);

function toneFor(status: string): BadgeTone {
  if (POSITIVE.has(status)) return 'success';
  if (ATTENTION.has(status)) return 'warning';
  if (NEGATIVE.has(status)) return 'danger';
  return 'neutral';
}

export interface StatusBadgeProps {
  status: string;
  className?: string;
}

/** Renders any of the platform's moderation/account status enums as a consistently coloured badge. */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <Badge tone={toneFor(status)} className={className}>
      {formatEnumLabel(status)}
    </Badge>
  );
}
