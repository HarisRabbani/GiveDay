import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { opportunitiesApi } from '../../api/opportunities';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { OrgLayout } from './OrgLayout';

export default function OrgFreshness() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);

  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', 'NEEDS_RECONFIRMATION', page],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, 'NEEDS_RECONFIRMATION', page - 1, 20),
    enabled: Boolean(orgId),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => opportunitiesApi.confirmAvailability(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organisation', orgId, 'opportunities'] });
      showToast({ title: 'Availability confirmed', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not confirm availability',
        description: isApiError(error)
          ? (error.detail ?? error.message)
          : 'Something went wrong. Please try again.',
        variant: 'error',
      }),
  });

  const opportunities = opportunitiesQuery.data?.items ?? [];

  return (
    <OrgLayout
      title="Needs reconfirming"
      description="Listings that have gone quiet for a while stop appearing in search until you confirm they're still accurate."
    >
      <Alert variant="info" className="mb-6">
        Confirming availability tells volunteers this listing is still current. Unconfirmed opportunities are
        hidden from public search after a period of inactivity.
      </Alert>

      {opportunitiesQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}

      {opportunitiesQuery.isError && (
        <ErrorState description="We couldn't load this list." onRetry={() => opportunitiesQuery.refetch()} />
      )}

      {opportunitiesQuery.data && opportunities.length === 0 && (
        <EmptyState title="All up to date" description="Nothing currently needs reconfirming." />
      )}

      <div className="space-y-4">
        {opportunities.map((opportunity) => (
          <Card
            key={opportunity.id}
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <h3 className="font-semibold text-ink">{opportunity.title}</h3>
              <p className="mt-1 text-sm text-ink-muted">
                {opportunity.lastAvailabilityConfirmedAt
                  ? `Last confirmed ${new Date(opportunity.lastAvailabilityConfirmedAt).toLocaleDateString('en-GB')}`
                  : 'Never confirmed'}
              </p>
            </div>
            <Button
              data-testid="confirm-availability"
              loading={confirmMutation.isPending}
              onClick={() => confirmMutation.mutate(opportunity.id)}
            >
              Confirm availability is still accurate
            </Button>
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
