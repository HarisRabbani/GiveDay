import { useCallback, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { bookingsApi, type BookingResponse } from '../../api/bookings';
import { isApiError } from '../../api/errors';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { formatDate, formatTimeRange } from '../../lib/format';
import type { BookingStatus } from '../../api/types';

const STATUS_LABELS: Record<BookingStatus, string> = {
  REQUESTED: 'Requested',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Completed',
  NO_SHOW: 'No-show',
};

const STATUS_TONES: Record<BookingStatus, BadgeTone> = {
  REQUESTED: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'danger',
  WITHDRAWN: 'neutral',
  CANCELLED: 'danger',
  COMPLETED: 'accent',
  NO_SHOW: 'danger',
};

export interface BookingCardProps {
  booking: BookingResponse;
  showCalendarLink?: boolean;
}

export function BookingCard({ booking, showCalendarLink }: BookingCardProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [cancelling, setCancelling] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  // Stable identity: Modal's focus-trap effect re-runs whenever `onClose` changes, which would
  // otherwise steal focus back to the dialog's close button on every keystroke in the textarea below.
  const closeCancelModal = useCallback(() => setCancelling(false), []);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['bookings'] });
  }

  const withdrawMutation = useMutation({
    mutationFn: () => bookingsApi.withdraw(booking.id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Booking withdrawn', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not withdraw booking',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const cancelMutation = useMutation({
    mutationFn: (reason: string) => bookingsApi.cancel(booking.id, reason),
    onSuccess: () => {
      invalidate();
      setCancelling(false);
      setCancellationReason('');
      showToast({ title: 'Booking cancelled', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not cancel booking',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <Card data-testid="booking-row" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-ink">
            <Link to={`/opportunities/${booking.opportunity.id}`} className="hover:underline">
              {booking.opportunity.title}
            </Link>
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">{booking.organisation.name}</p>
        </div>
        <Badge tone={STATUS_TONES[booking.status]}>{STATUS_LABELS[booking.status]}</Badge>
      </div>

      <p className="text-sm text-ink">
        {formatDate(booking.slot.date)} · {formatTimeRange(booking.slot.startTime, booking.slot.endTime)}
        {booking.partySize > 1 && ` · Party of ${booking.partySize}`}
      </p>

      <p className="text-xs text-ink-subtle">Reference {booking.reference}</p>

      {booking.organisationResponse && (
        <p className="rounded-lg bg-surface px-3 py-2 text-sm text-ink-muted">
          {booking.organisationResponse}
        </p>
      )}

      {booking.status === 'CANCELLED' && booking.cancellationReason && (
        <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger">
          Reason: {booking.cancellationReason}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
        {showCalendarLink && (booking.status === 'ACCEPTED' || booking.status === 'REQUESTED') && (
          <a
            href={bookingsApi.calendarUrl(booking.id)}
            className="text-sm font-medium text-accent hover:underline"
          >
            Add to calendar
          </a>
        )}
        {booking.conversationId && (
          <Link
            to={`/messages/${booking.conversationId}`}
            className="text-sm font-medium text-accent hover:underline"
          >
            Message
          </Link>
        )}
        {booking.canWithdraw && (
          <Button
            size="sm"
            variant="secondary"
            loading={withdrawMutation.isPending}
            onClick={() => withdrawMutation.mutate()}
          >
            Withdraw
          </Button>
        )}
        {booking.canCancel && (
          <Button size="sm" variant="danger" onClick={() => setCancelling(true)}>
            Cancel
          </Button>
        )}
      </div>

      <Modal
        open={cancelling}
        onClose={closeCancelModal}
        title="Cancel this booking?"
        footer={
          <>
            <Button variant="secondary" onClick={closeCancelModal}>
              Keep booking
            </Button>
            <Button
              variant="danger"
              loading={cancelMutation.isPending}
              disabled={!cancellationReason.trim()}
              onClick={() => cancelMutation.mutate(cancellationReason.trim())}
            >
              Cancel booking
            </Button>
          </>
        }
      >
        <FormField label="Reason for cancelling" required>
          <Textarea
            rows={3}
            value={cancellationReason}
            onChange={(event) => setCancellationReason(event.target.value)}
            placeholder="Let the organisation know why you can no longer make it"
          />
        </FormField>
      </Modal>
    </Card>
  );
}
