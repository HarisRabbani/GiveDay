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

export default function SavedOrganisations() {
  const [page, setPage] = useState(0);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const query = useQuery({
    queryKey: ['favourites', 'organisations', page],
    queryFn: () => favouritesApi.organisations(page),
  });

  const removeMutation = useMutation({
    mutationFn: (organisationId: string) => favouritesApi.removeOrganisation(organisationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favourites', 'organisations'] });
      showToast({ title: 'Removed from saved organisations', variant: 'success' });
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
      <PageHeader title="Saved organisations" description="Organisations you've bookmarked to follow." />

      {query.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState
          description="We couldn't load your saved organisations."
          onRetry={() => query.refetch()}
        />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No saved organisations"
          description="Save an organisation while browsing to find it here later."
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
            {query.data.items.map(({ organisation, favouritedAt }) => (
              <Card key={organisation.id} className="flex flex-col gap-2">
                <p className="font-semibold text-ink">
                  <Link to={`/organisations/${organisation.slug}`} className="hover:underline">
                    {organisation.name}
                  </Link>
                </p>
                {organisation.description && (
                  <p className="line-clamp-2 text-sm text-ink-muted">{organisation.description}</p>
                )}
                <p className="text-xs text-ink-subtle">{organisation.city ?? 'Location not given'}</p>
                <div className="mt-auto flex items-center justify-between pt-2">
                  <span className="text-xs text-ink-subtle">
                    Saved {new Date(favouritedAt).toLocaleDateString('en-GB')}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(organisation.id)}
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
