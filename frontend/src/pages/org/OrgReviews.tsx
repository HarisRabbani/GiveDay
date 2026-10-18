import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { reviewsApi } from '../../api/reviews';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { StarRating } from '../../components/ui/StarRating';
import { OrgLayout } from './OrgLayout';

function RatingBreakdown({
  average,
  count,
  breakdown,
}: {
  average: number | null;
  count: number;
  breakdown: Record<number, number>;
}) {
  const max = Math.max(1, ...Object.values(breakdown));
  return (
    <Card className="flex flex-col gap-6 sm:flex-row sm:items-center">
      <div className="text-center sm:border-r sm:border-border sm:pr-6">
        <p className="text-4xl font-semibold text-ink">{average != null ? average.toFixed(1) : '–'}</p>
        <StarRating value={average ? Math.round(average) : 0} className="mt-1 justify-center" />
        <p className="mt-1 text-sm text-ink-subtle">
          {count} review{count === 1 ? '' : 's'}
        </p>
      </div>
      <div className="flex-1 space-y-1.5">
        {[5, 4, 3, 2, 1].map((star) => {
          const value = breakdown[star] ?? 0;
          return (
            <div key={star} className="flex items-center gap-2 text-sm">
              <span className="w-3 text-ink-muted">{star}</span>
              <div className="h-2 flex-1 rounded-full bg-surface">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${(value / max) * 100}%` }} />
              </div>
              <span className="w-6 text-right text-ink-subtle">{value}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export default function OrgReviews() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const [page, setPage] = useState(1);

  const reviewsQuery = useQuery({
    queryKey: ['organisation', orgId, 'reviews', page],
    queryFn: () => reviewsApi.forOrganisation(orgId, page - 1, 10),
    enabled: Boolean(orgId),
  });

  return (
    <OrgLayout title="Reviews" description="What volunteers have said publicly about your organisation.">
      {reviewsQuery.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-24" />
        </div>
      )}

      {reviewsQuery.isError && (
        <ErrorState description="We couldn't load reviews." onRetry={() => reviewsQuery.refetch()} />
      )}

      {reviewsQuery.data && (
        <div className="space-y-6">
          <RatingBreakdown
            average={
              reviewsQuery.data.rating.average != null ? Number(reviewsQuery.data.rating.average) : null
            }
            count={reviewsQuery.data.rating.count}
            breakdown={reviewsQuery.data.rating.breakdown}
          />

          {reviewsQuery.data.reviews.items.length === 0 && (
            <EmptyState
              title="No reviews yet"
              description="Reviews from volunteers will appear here once they've completed a booking."
            />
          )}

          <div className="space-y-4">
            {reviewsQuery.data.reviews.items.map((review) => (
              <Card key={review.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-ink">{review.authorDisplayName}</p>
                    {review.opportunityTitle && (
                      <p className="text-sm text-ink-subtle">{review.opportunityTitle}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <StarRating value={review.overallRating ?? 0} size="sm" />
                    <span className="text-xs text-ink-subtle">
                      {new Date(review.createdAt).toLocaleDateString('en-GB')}
                    </span>
                  </div>
                </div>
                {review.comment && <p className="mt-3 text-sm text-ink">{review.comment}</p>}
              </Card>
            ))}
          </div>

          <Pagination page={page} totalPages={reviewsQuery.data.reviews.totalPages} onPageChange={setPage} />
        </div>
      )}
    </OrgLayout>
  );
}
