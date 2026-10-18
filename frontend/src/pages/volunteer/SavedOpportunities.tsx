import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { favouritesApi } from '../../api/favourites';
import { isApiError } from '../../api/errors';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';

export default function SavedOpportunities() {
  const [page, setPage] = useState(0);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const query = useQuery({
    queryKey: ['favourites', 'opportunities', page],
    queryFn: () => favouritesApi.opportunities(page),
  });

  const removeMutation = useMutation({
    mutationFn: (opportunityId: string) => favouritesApi.removeOpportunity(opportunityId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favourites', 'opportunities'] });
      showToast({ title: 'Removed from saved opportunities', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not remove',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Saved opportunities"
        description="Opportunities you've bookmarked to come back to."
      />

      {query.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState
          description="We couldn't load your saved opportunities."
          onRetry={() => query.refetch()}
        />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No saved opportunities"
          description="Save an opportunity while browsing to find it here later."
          action={
            <Link to="/opportunities" className="text-sm font-medium text-accent hover:underline">
              Browse opportunities
            </Link>
          }
        />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {query.data.items.map((favourite) => (
              <Card key={favourite.opportunityId} className="flex flex-col gap-2">
                <p className="font-semibold text-ink">
                  <Link to={`/opportunities/${favourite.opportunityId}`} className="hover:underline">
                    {favourite.title}
                  </Link>
                </p>
                <p className="line-clamp-2 text-sm text-ink-muted">{favourite.summary}</p>
                <p className="text-xs text-ink-subtle">
                  {favourite.organisation.name}
                  {favourite.remote ? ' · Remote' : favourite.city ? ` · ${favourite.city}` : ''}
                </p>
                <div className="mt-auto pt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(favourite.opportunityId)}
                  >
                    Remove
                  </Button>
                </div>
              </Card>
            ))}
          </div>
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
