import { useEffect, useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { FormField } from '../../../components/ui/FormField';
import { Modal } from '../../../components/ui/Modal';
import { Textarea } from '../../../components/ui/Textarea';

export type ModerationAction =
  'approve' | 'reject' | 'request-changes' | 'suspend' | 'restore' | 'archive' | 'remove' | 'reactivate';

const ACTION_LABELS: Record<ModerationAction, string> = {
  approve: 'Approve',
  reject: 'Reject',
  'request-changes': 'Request changes',
  suspend: 'Suspend',
  restore: 'Restore',
  archive: 'Archive',
  remove: 'Remove',
  reactivate: 'Reactivate',
};

/** The one rule that applies to every moderation decision: a reason is required for
 *  reject, request changes and suspend (and for removing a review) — optional otherwise. */
const REASON_REQUIRED: Record<ModerationAction, boolean> = {
  approve: false,
  reject: true,
  'request-changes': true,
  suspend: true,
  restore: false,
  archive: false,
  remove: true,
  reactivate: false,
};

const DESTRUCTIVE = new Set<ModerationAction>(['reject', 'suspend', 'archive', 'remove']);

export interface ModerationDialogProps {
  /** The action being confirmed, or null to keep the dialog closed. */
  action: ModerationAction | null;
  /** A short description of the item being acted on, e.g. "this organisation" or the item's name. */
  itemLabel: string;
  onClose: () => void;
  onConfirm: (reason: string | undefined) => Promise<unknown>;
}

/**
 * Shared confirmation dialog for every admin moderation decision (organisations,
 * opportunities, availability posts, media, reviews, users). Enforces the reason
 * requirement client-side before submitting, on top of the server-side check.
 */
export function ModerationDialog({ action, itemLabel, onClose, onConfirm }: ModerationDialogProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setTouched(false);
    setError(null);
    setSubmitting(false);
  }, [action]);

  if (!action) return null;

  const required = REASON_REQUIRED[action];
  const trimmedReason = reason.trim();
  const reasonMissing = required && trimmedReason.length === 0;

  async function handleConfirm() {
    setTouched(true);
    if (reasonMissing) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(trimmedReason.length > 0 ? trimmedReason : undefined);
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${ACTION_LABELS[action]} ${itemLabel}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={DESTRUCTIVE.has(action) ? 'danger' : 'primary'}
            onClick={handleConfirm}
            loading={submitting}
            data-testid="confirm-moderation"
          >
            {ACTION_LABELS[action]}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <FormField
          label={required ? 'Reason' : 'Reason (optional)'}
          required={required}
          description={required ? undefined : 'Shared with them alongside the decision, if given.'}
          error={touched && reasonMissing ? 'Give a reason for this decision' : undefined}
        >
          <Textarea
            data-testid="moderation-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            onBlur={() => setTouched(true)}
            rows={3}
            placeholder={required ? 'Explain why, so it can be shared with them' : undefined}
          />
        </FormField>
      </div>
    </Modal>
  );
}
