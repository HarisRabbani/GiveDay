import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { opportunitiesApi, type OpportunityDetailResponse } from '../../api/opportunities';
import type { ModerationStatus } from '../../api/types';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { useIsOrgAdmin, OrgLayout } from './OrgLayout';

const STATUS_LABELS: Record<ModerationStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
  ARCHIVED: 'Archived',
  NEEDS_RECONFIRMATION: 'Needs reconfirmation',
};

const STATUS_TONES: Record<ModerationStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING_APPROVAL: 'accent',
  CHANGES_REQUESTED: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  SUSPENDED: 'danger',
  ARCHIVED: 'neutral',
  NEEDS_RECONFIRMATION: 'warning',
};

function friendlyError(error: unknown): string {
  return isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong. Please try again.';
}

export default function OrgOpportunities() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const isAdmin = useIsOrgAdmin();
  const [status, setStatus] = useState<ModerationStatus | ''>('');
  const [page, setPage] = useState(1);

  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', status, page],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, status || undefined, page - 1, 20),
    enabled: Boolean(orgId),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'opportunities'] });
  }

  const submitMutation = useMutation({
    mutationFn: (id: string) => opportunitiesApi.submit(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Submitted for approval', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not submit', description: friendlyError(error), variant: 'error' }),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => opportunitiesApi.confirmAvailability(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Availability confirmed', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not confirm availability',
        description: friendlyError(error),
        variant: 'error',
      }),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => opportunitiesApi.archive(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Opportunity archived', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not archive', description: friendlyError(error), variant: 'error' }),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => opportunitiesApi.restore(id),
    onSuccess: () => {
      invalidate();
      showToast({ title: 'Opportunity restored to draft', variant: 'success' });
    },
    onError: (error) =>
      showToast({ title: 'Could not restore', description: friendlyError(error), variant: 'error' }),
  });

  const opportunities = opportunitiesQuery.data?.items ?? [];

  function canSubmit(opportunity: OpportunityDetailResponse) {
    return ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(opportunity.moderationStatus);
  }

  return (
    <OrgLayout
      title="Opportunities"
      description="Everything your organisation has listed, whatever its moderation status."
      actions={<Button onClick={() => navigate(`/org/${orgId}/opportunities/new`)}>New opportunity</Button>}
    >
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label htmlFor="opportunity-status-filter" className="text-sm font-medium text-ink">
          Status
        </label>
        <Select
          id="opportunity-status-filter"
          className="w-56"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as ModerationStatus | '');
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>

      {opportunitiesQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      )}

      {opportunitiesQuery.isError && (
        <ErrorState
          description="We couldn't load your opportunities."
          onRetry={() => opportunitiesQuery.refetch()}
        />
      )}

      {opportunitiesQuery.data && opportunities.length === 0 && (
        <EmptyState
          title="No opportunities here"
          description="Try a different status filter, or create your first opportunity."
          action={
            <Button onClick={() => navigate(`/org/${orgId}/opportunities/new`)}>New opportunity</Button>
          }
        />
      )}

      <div className="space-y-4">
        {opportunities.map((opportunity) => (
          <Card key={opportunity.id} data-testid="opportunity-row">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-ink">
                    <Link
                      to={`/org/${orgId}/opportunities/${opportunity.id}/edit`}
                      className="hover:underline"
                    >
                      {opportunity.title}
                    </Link>
                  </h3>
                  <Badge tone={STATUS_TONES[opportunity.moderationStatus]}>
                    {STATUS_LABELS[opportunity.moderationStatus]}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{opportunity.summary}</p>
                <p className="mt-2 text-xs text-ink-subtle">
                  {opportunity.remote ? 'Remote' : (opportunity.city ?? 'No location set')} &middot;{' '}
                  {opportunity.upcomingSlotCount} upcoming date
                  {opportunity.upcomingSlotCount === 1 ? '' : 's'}
                </p>
                {opportunity.moderationReason &&
                  (opportunity.moderationStatus === 'REJECTED' ||
                    opportunity.moderationStatus === 'CHANGES_REQUESTED') && (
                    <p className="mt-2 rounded-md bg-warning-light px-3 py-2 text-sm text-warning">
                      {opportunity.moderationReason}
                    </p>
                  )}
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(`/org/${orgId}/opportunities/${opportunity.id}/edit`)}
                >
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(`/org/${orgId}/opportunities/${opportunity.id}/slots`)}
                >
                  Manage dates
                </Button>
                {canSubmit(opportunity) && (
                  <Button
                    size="sm"
                    loading={submitMutation.isPending}
                    onClick={() => submitMutation.mutate(opportunity.id)}
                  >
                    Submit for approval
                  </Button>
                )}
                {opportunity.moderationStatus === 'NEEDS_RECONFIRMATION' && (
                  <Button
                    size="sm"
                    data-testid="confirm-availability"
                    loading={confirmMutation.isPending}
                    onClick={() => confirmMutation.mutate(opportunity.id)}
                  >
                    Confirm availability
                  </Button>
                )}
                {isAdmin && opportunity.moderationStatus === 'ARCHIVED' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={restoreMutation.isPending}
                    onClick={() => restoreMutation.mutate(opportunity.id)}
                  >
                    Restore
                  </Button>
                )}
                {isAdmin && opportunity.moderationStatus !== 'ARCHIVED' && (
                  <Button
                    variant="danger"
                    size="sm"
                    loading={archiveMutation.isPending}
                    onClick={() => {
                      if (
                        window.confirm(`Archive "${opportunity.title}"? It will stop appearing in search.`)
                      ) {
                        archiveMutation.mutate(opportunity.id);
                      }
                    }}
                  >
                    Archive
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {opportunitiesQuery.data && (
        <Pagination
          page={page}
          totalPages={opportunitiesQuery.data.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      )}
    </OrgLayout>
  );
}
