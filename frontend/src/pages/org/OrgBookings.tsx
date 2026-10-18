import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { opportunitiesApi } from '../../api/opportunities';
import { bookingsApi, type BookingResponse } from '../../api/bookings';
import { isApiError } from '../../api/errors';
import type { BookingStatus } from '../../api/types';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DateInput } from '../../components/ui/DateInput';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const STATUS_TONES: Record<BookingStatus, BadgeTone> = {
  REQUESTED: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'danger',
  WITHDRAWN: 'neutral',
  CANCELLED: 'neutral',
  COMPLETED: 'accent',
  NO_SHOW: 'danger',
};

type ResponseAction = { booking: BookingResponse; kind: 'accept' | 'decline' };

function friendlyError(error: unknown): string {
  if (isApiError(error) && error.code === 'booking.slot_full') {
    return 'This date is now full, so the booking cannot be accepted. Decline it, or add more capacity first.';
  }
  return isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.';
}

export default function OrgBookings() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [page, setPage] = useState(1);
  const [responseAction, setResponseAction] = useState<ResponseAction | null>(null);
  const [responseMessage, setResponseMessage] = useState('');

  // Every opportunity the organisation runs, so a coordinator can narrow the list to
  // the one they are actually staffing rather than reading the whole diary.
  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', 'for-filter'],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, undefined, 0, 100),
  });

  const bookingsQuery = useQuery({
    queryKey: ['organisation', orgId, 'bookings', status, from, to, opportunityId, page],
    queryFn: () =>
      bookingsApi.forOrganisation(orgId, {
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
        opportunityId: opportunityId || undefined,
        page: page - 1,
        pageSize: 20,
      }),
    enabled: Boolean(orgId),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'bookings'] });
  }

  const respondMutation = useMutation({
    mutationFn: (vars: { id: string; kind: 'accept' | 'decline'; message: string }) =>
      vars.kind === 'accept'
        ? bookingsApi.accept(vars.id, vars.message || undefined)
        : bookingsApi.decline(vars.id, vars.message || undefined),
    onSuccess: (_data, vars) => {
      invalidate();
      setResponseAction(null);
      setResponseMessage('');
      showToast({
        title: vars.kind === 'accept' ? 'Booking accepted' : 'Booking declined',
        variant: 'success',
      });
    },
    onError: (error) =>
      showToast({ title: 'Could not respond', description: friendlyError(error), variant: 'error' }),
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => bookingsApi.complete(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Marked as completed', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not update booking', description: friendlyError(error), variant: 'error' }),
  });

  const noShowMutation = useMutation({
    mutationFn: (id: string) => bookingsApi.markNoShow(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Marked as a no-show', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not update booking', description: friendlyError(error), variant: 'error' }),
  });

  const bookings = bookingsQuery.data?.items ?? [];

  return (
    <OrgLayout
      title="Booking requests"
      description="Accept or decline requests, and record what happened afterwards."
    >
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <FormField label="Opportunity" htmlFor="booking-opportunity-filter">
          <Select
            id="booking-opportunity-filter"
            className="w-64"
            value={opportunityId}
            onChange={(event) => {
              setOpportunityId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All opportunities</option>
            {opportunitiesQuery.data?.items.map((opportunity) => (
              <option key={opportunity.id} value={opportunity.id}>
                {opportunity.title}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Status" htmlFor="booking-status-filter">
          <Select
            id="booking-status-filter"
            className="w-48"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as BookingStatus | '');
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {(
              [
                'REQUESTED',
                'ACCEPTED',
                'DECLINED',
                'WITHDRAWN',
                'CANCELLED',
                'COMPLETED',
                'NO_SHOW',
              ] as BookingStatus[]
            ).map((value) => (
              <option key={value} value={value}>
                {value.replace('_', '-')}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="From" htmlFor="booking-from">
          <DateInput
            id="booking-from"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </FormField>
        <FormField label="To" htmlFor="booking-to">
          <DateInput
            id="booking-to"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </FormField>
      </div>

      {bookingsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}

      {bookingsQuery.isError && (
        <ErrorState
          description="We couldn't load booking requests."
          onRetry={() => bookingsQuery.refetch()}
        />
      )}

      {bookingsQuery.data && bookings.length === 0 && (
        <EmptyState title="No bookings match these filters" description="Try widening your filters." />
      )}

      <div className="space-y-4">
        {bookings.map((booking) => (
          <Card key={booking.id} data-testid="booking-request-row">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-ink">{booking.opportunity.title}</h3>
                  <Badge tone={STATUS_TONES[booking.status]}>{booking.status.replace('_', '-')}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  {booking.slot.date} &middot; {booking.slot.startTime}&ndash;{booking.slot.endTime} &middot;{' '}
                  {booking.slot.remainingCapacity} spaces left on this date
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  Party of {booking.partySize} &middot; {booking.organiser.displayName}
                  {booking.companyName && ` · ${booking.companyName}`}
                  {booking.teamName && ` · ${booking.teamName}`}
                </p>
                {/* The volunteer quotes this reference, and it appears on their calendar
                    entry and volunteering confirmation, so the organisation needs it too. */}
                <p className="mt-1 font-mono text-xs text-ink-subtle">{booking.reference}</p>
                {booking.volunteerMessage && (
                  <p className="mt-2 rounded-md bg-surface p-3 text-sm text-ink">
                    "{booking.volunteerMessage}"
                  </p>
                )}
                {booking.organisationResponse && (
                  <p className="mt-2 text-sm text-ink-subtle">
                    Your response: "{booking.organisationResponse}"
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {booking.canAccept && (
                  <Button
                    data-testid="accept-booking"
                    size="sm"
                    onClick={() => {
                      setResponseAction({ booking, kind: 'accept' });
                      setResponseMessage('');
                    }}
                  >
                    Accept
                  </Button>
                )}
                {booking.canDecline && (
                  <Button
                    data-testid="decline-booking"
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setResponseAction({ booking, kind: 'decline' });
                      setResponseMessage('');
                    }}
                  >
                    Decline
                  </Button>
                )}
                {booking.canComplete && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={completeMutation.isPending}
                      onClick={() => completeMutation.mutate(booking.id)}
                    >
                      Completed
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={noShowMutation.isPending}
                      onClick={() => noShowMutation.mutate(booking.id)}
                    >
                      No-show
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {bookingsQuery.data && (
        <Pagination
          page={page}
          totalPages={bookingsQuery.data.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      )}

      <Modal
        open={responseAction !== null}
        onClose={() => setResponseAction(null)}
        title={responseAction?.kind === 'accept' ? 'Accept this booking?' : 'Decline this booking?'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResponseAction(null)}>
              Cancel
            </Button>
            <Button
              variant={responseAction?.kind === 'decline' ? 'danger' : 'primary'}
              loading={respondMutation.isPending}
              onClick={() =>
                responseAction &&
                respondMutation.mutate({
                  id: responseAction.booking.id,
                  kind: responseAction.kind,
                  message: responseMessage,
                })
              }
            >
              {responseAction?.kind === 'accept' ? 'Accept booking' : 'Decline booking'}
            </Button>
          </>
        }
      >
        {responseAction?.kind === 'decline' && (
          <Alert variant="warning" className="mb-4">
            The volunteer will be told this booking was declined.
          </Alert>
        )}
        <FormField label="Message to the volunteer (optional)" htmlFor="booking-response-message">
          <Textarea
            id="booking-response-message"
            rows={3}
            value={responseMessage}
            onChange={(event) => setResponseMessage(event.target.value)}
          />
        </FormField>
      </Modal>
    </OrgLayout>
  );
}
