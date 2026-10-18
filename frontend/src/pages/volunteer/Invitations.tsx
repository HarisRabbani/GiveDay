import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { invitationsApi, type InvitationStatus } from '../../api/invitations';
import { isApiError } from '../../api/errors';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { formatDate } from '../../lib/format';

const STATUS_LABELS: Record<InvitationStatus, string> = {
  PENDING: 'Awaiting your reply',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  WITHDRAWN: 'Withdrawn by organisation',
  EXPIRED: 'Expired',
};

const STATUS_TONES: Record<InvitationStatus, BadgeTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'neutral',
  WITHDRAWN: 'neutral',
  EXPIRED: 'neutral',
};

const STATUS_OPTIONS: { value: InvitationStatus | ''; label: string }[] = [
  { value: '', label: 'All invitations' },
  { value: 'PENDING', label: 'Awaiting your reply' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'DECLINED', label: 'Declined' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
  { value: 'EXPIRED', label: 'Expired' },
];

export default function Invitations() {
  const [status, setStatus] = useState<InvitationStatus | ''>('');
  const [page, setPage] = useState(0);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const query = useQuery({
    queryKey: ['invitations', 'mine', status, page],
    queryFn: () => invitationsApi.mine(status || undefined, page),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => invitationsApi.accept(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      showToast({ title: 'Invitation accepted', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not accept invitation',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const declineMutation = useMutation({
    mutationFn: (id: string) => invitationsApi.decline(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
      showToast({ title: 'Invitation declined', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not decline invitation',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invitations"
        description="Opportunities organisations have invited you or your team to."
      />

      <div className="max-w-xs">
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as InvitationStatus | '');
            setPage(0);
          }}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your invitations." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No invitations"
          description="If your availability post catches an organisation's eye, their invitation will appear here."
        />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-4">
          {query.data.items.map((invitation) => (
            <Card key={invitation.id} data-testid="invitation-row" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">
                    <Link to={`/opportunities/${invitation.opportunity.id}`} className="hover:underline">
                      {invitation.opportunity.title}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-sm text-ink-muted">from {invitation.organisation.name}</p>
                </div>
                <Badge tone={STATUS_TONES[invitation.status]}>{STATUS_LABELS[invitation.status]}</Badge>
              </div>

              {invitation.message && (
                <p className="rounded-lg bg-surface px-3 py-2 text-sm text-ink-muted">{invitation.message}</p>
              )}

              <p className="text-xs text-ink-subtle">
                {invitation.status === 'PENDING'
                  ? `Expires ${formatDate(invitation.expiresAt.slice(0, 10))}`
                  : invitation.respondedAt && `Responded ${formatDate(invitation.respondedAt.slice(0, 10))}`}
              </p>

              {invitation.status === 'PENDING' && (
                <div className="flex gap-2 pt-1">
                  <Button
                    size="sm"
                    data-testid="accept-invitation"
                    loading={acceptMutation.isPending}
                    onClick={() => acceptMutation.mutate(invitation.id)}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={declineMutation.isPending}
                    onClick={() => declineMutation.mutate(invitation.id)}
                  >
                    Decline
                  </Button>
                </div>
              )}

              {invitation.bookingId && (
                <Link
                  to="/my/bookings"
                  className="inline-block text-sm font-medium text-accent hover:underline"
                >
                  View booking
                </Link>
              )}
            </Card>
          ))}
          <Pagination
            page={page + 1}
            totalPages={query.data.totalPages}
            onPageChange={(p) => setPage(p - 1)}
          />
        </div>
      )}
    </div>
  );
}
