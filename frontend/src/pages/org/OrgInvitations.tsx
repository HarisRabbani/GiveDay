import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { invitationsApi, type InvitationStatus } from '../../api/invitations';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

const STATUS_TONES: Record<InvitationStatus, BadgeTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  DECLINED: 'danger',
  WITHDRAWN: 'neutral',
  EXPIRED: 'neutral',
};

export default function OrgInvitations() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [status, setStatus] = useState<InvitationStatus | ''>('');
  const [page, setPage] = useState(1);

  const invitationsQuery = useQuery({
    queryKey: ['organisation', orgId, 'invitations', status, page],
    queryFn: () => invitationsApi.forOrganisation(orgId, status || undefined, page - 1, 20),
    enabled: Boolean(orgId),
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => invitationsApi.withdraw(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'invitations'] });
      showToast({ title: 'Invitation withdrawn', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not withdraw invitation',
        description: isApiError(error)
          ? (error.detail ?? error.message)
          : 'Something went wrong. Please try again.',
        variant: 'error',
      }),
  });

  const invitations = invitationsQuery.data?.items ?? [];

  return (
    <OrgLayout
      title="Invitations sent"
      description="Volunteers your organisation has invited to specific opportunities."
    >
      <div className="mb-6">
        <FormField label="Status" htmlFor="invitation-status-filter">
          <Select
            id="invitation-status-filter"
            className="w-56"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as InvitationStatus | '');
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="DECLINED">Declined</option>
            <option value="WITHDRAWN">Withdrawn</option>
            <option value="EXPIRED">Expired</option>
          </Select>
        </FormField>
      </div>

      {invitationsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}

      {invitationsQuery.isError && (
        <ErrorState description="We couldn't load invitations." onRetry={() => invitationsQuery.refetch()} />
      )}

      {invitationsQuery.data && invitations.length === 0 && (
        <EmptyState title="No invitations" description="Invite volunteers from the Find volunteers page." />
      )}

      <div className="space-y-4">
        {invitations.map((invitation) => (
          <Card
            key={invitation.id}
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-ink">{invitation.recipient.displayName}</h3>
                <Badge tone={STATUS_TONES[invitation.status]}>{invitation.status}</Badge>
              </div>
              <p className="mt-1 text-sm text-ink-muted">Invited to {invitation.opportunity.title}</p>
              {invitation.message && <p className="mt-2 text-sm text-ink">"{invitation.message}"</p>}
              <p className="mt-1 text-xs text-ink-subtle">
                Sent {new Date(invitation.createdAt).toLocaleDateString('en-GB')}
              </p>
            </div>
            {invitation.status === 'PENDING' && (
              <Button
                variant="secondary"
                size="sm"
                loading={withdrawMutation.isPending}
                onClick={() => withdrawMutation.mutate(invitation.id)}
              >
                Withdraw
              </Button>
            )}
          </Card>
        ))}
      </div>

      {invitationsQuery.data && (
        <Pagination
          page={page}
          totalPages={invitationsQuery.data.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      )}
    </OrgLayout>
  );
}
