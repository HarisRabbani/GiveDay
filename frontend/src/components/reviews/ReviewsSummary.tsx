import type { RatingBreakdownResponse, ReviewResponse } from '../../api/reviews';
import { Avatar } from '../ui/Avatar';
import { StarRating } from '../ui/StarRating';
import { formatDate } from '../../lib/format';

export interface ReviewsSummaryProps {
  rating: RatingBreakdownResponse;
  reviews: ReviewResponse[];
}

/** Shows a rating's average/count/breakdown alongside its most recent written reviews. */
export function ReviewsSummary({ rating, reviews }: ReviewsSummaryProps) {
  const maxCount = Math.max(1, ...Object.values(rating.breakdown));

  if (rating.count === 0) {
    return <p className="text-sm text-ink-muted">No reviews yet.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="text-center sm:text-left">
          <p className="text-3xl font-semibold text-ink">{rating.average?.toFixed(1) ?? '—'}</p>
          <StarRating value={Math.round(rating.average ?? 0)} label="Average rating" />
          <p className="mt-1 text-sm text-ink-muted">
            {rating.count} review{rating.count === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex-1 space-y-1">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = rating.breakdown[star] ?? 0;
            return (
              <div key={star} className="flex items-center gap-2 text-xs text-ink-subtle">
                <span className="w-8">{star} star</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${(count / maxCount) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-right">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      <ul className="space-y-4">
        {reviews.map((review) => (
          <li key={review.id} className="border-t border-border pt-4">
            <div className="flex items-center gap-3">
              <Avatar name={review.authorDisplayName} size="sm" />
              <div>
                <p className="text-sm font-medium text-ink">{review.authorDisplayName}</p>
                <p className="text-xs text-ink-subtle">{formatDate(review.createdAt.slice(0, 10))}</p>
              </div>
              {review.overallRating !== null && (
                <StarRating value={review.overallRating} size="sm" className="ml-auto" />
              )}
            </div>
            {review.comment && <p className="mt-2 text-sm text-ink-muted">{review.comment}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
