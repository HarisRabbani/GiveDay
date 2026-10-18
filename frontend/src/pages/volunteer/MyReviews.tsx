import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { reviewsApi, type PendingReviewResponse } from '../../api/reviews';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { StarRating } from '../../components/ui/StarRating';
import { Tabs } from '../../components/ui/Tabs';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { formatDate } from '../../lib/format';

interface RatingState {
  overallRating: number;
  communicationRating: number;
  organisationRating: number;
  accuracyRating: number;
  comment: string;
}

const EMPTY_RATING: RatingState = {
  overallRating: 0,
  communicationRating: 0,
  organisationRating: 0,
  accuracyRating: 0,
  comment: '',
};

function ReviewForm({ pending, onCancel }: { pending: PendingReviewResponse; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [rating, setRating] = useState<RatingState>(EMPTY_RATING);

  const createMutation = useMutation({
    mutationFn: () =>
      reviewsApi.create({
        bookingId: pending.bookingId,
        direction: 'VOLUNTEER_TO_ORGANISATION',
        overallRating: rating.overallRating || undefined,
        communicationRating: rating.communicationRating || undefined,
        organisationRating: rating.organisationRating || undefined,
        accuracyRating: rating.accuracyRating || undefined,
        comment: rating.comment || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
      showToast({ title: 'Review submitted', variant: 'success' });
      onCancel();
    },
    onError: (error) =>
      showToast({
        title: 'Could not submit review',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <Modal
      open
      onClose={onCancel}
      title={`Review ${pending.opportunity.title}`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            loading={createMutation.isPending}
            // Every rating below is required by the server, so the button stays shut
            // until all four are given rather than letting the volunteer submit something
            // that will only be refused.
            disabled={
              rating.overallRating === 0 ||
              rating.communicationRating === 0 ||
              rating.organisationRating === 0 ||
              rating.accuracyRating === 0
            }
            onClick={() => createMutation.mutate()}
          >
            Submit review
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField label="Overall rating" required>
          <StarRating
            value={rating.overallRating}
            onChange={(v) => setRating((r) => ({ ...r, overallRating: v }))}
            label="Overall rating"
          />
        </FormField>
        <FormField label="Communication" required>
          <StarRating
            value={rating.communicationRating}
            onChange={(v) => setRating((r) => ({ ...r, communicationRating: v }))}
            label="Communication rating"
          />
        </FormField>
        <FormField label="Organisation" required>
          <StarRating
            value={rating.organisationRating}
            onChange={(v) => setRating((r) => ({ ...r, organisationRating: v }))}
            label="Organisation rating"
          />
        </FormField>
        <FormField label="Accuracy of the listing" required>
          <StarRating
            value={rating.accuracyRating}
            onChange={(v) => setRating((r) => ({ ...r, accuracyRating: v }))}
            label="Accuracy rating"
          />
        </FormField>
        <FormField label="Comment" description="Optional — shared publicly on the organisation's profile.">
          <Textarea
            rows={4}
            value={rating.comment}
            onChange={(event) => setRating((r) => ({ ...r, comment: event.target.value }))}
            maxLength={4000}
          />
        </FormField>
      </div>
    </Modal>
  );
}

function WrittenReviews() {
  const query = useQuery({ queryKey: ['reviews', 'mine'], queryFn: () => reviewsApi.mine() });

  if (query.isLoading) return <Skeleton className="h-64" />;
  if (query.isError)
    return <ErrorState description="We couldn't load your reviews." onRetry={() => query.refetch()} />;
  if (query.data && query.data.items.length === 0) {
    return <EmptyState title="You haven't written any reviews yet" />;
  }

  return (
    <div className="space-y-4">
      {query.data?.items.map((review) => (
        <Card key={review.id} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-ink">{review.opportunityTitle}</p>
            {review.overallRating !== null && <StarRating value={review.overallRating} size="sm" />}
          </div>
          <p className="text-sm text-ink-muted">{review.organisationName}</p>
          {review.comment && <p className="text-sm text-ink">{review.comment}</p>}
          <p className="text-xs text-ink-subtle">
            Reference {review.bookingReference} · {formatDate(review.createdAt.slice(0, 10))}
          </p>
        </Card>
      ))}
    </div>
  );
}

function PendingReviews() {
  const query = useQuery({ queryKey: ['reviews', 'pending'], queryFn: reviewsApi.pending });
  const [reviewing, setReviewing] = useState<PendingReviewResponse | null>(null);

  if (query.isLoading) return <Skeleton className="h-64" />;
  if (query.isError)
    return (
      <ErrorState
        description="We couldn't load bookings awaiting a review."
        onRetry={() => query.refetch()}
      />
    );
  if (query.data && query.data.length === 0) {
    return (
      <EmptyState
        title="Nothing to review"
        description="Completed bookings needing a review will appear here."
      />
    );
  }

  return (
    <div className="space-y-4">
      {query.data?.map((pending) => (
        <Card key={pending.bookingId} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">{pending.opportunity.title}</p>
            <p className="text-sm text-ink-muted">
              {pending.organisation.name} · {formatDate(pending.slotDate)}
            </p>
          </div>
          <Button size="sm" onClick={() => setReviewing(pending)}>
            Leave a review
          </Button>
        </Card>
      ))}
      {reviewing && <ReviewForm pending={reviewing} onCancel={() => setReviewing(null)} />}
    </div>
  );
}

export default function MyReviews() {
  const [tab, setTab] = useState('pending');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your reviews"
        description="Reviews you've written, and completed bookings waiting for one."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'pending', label: 'Awaiting your review', panel: <PendingReviews /> },
          { value: 'written', label: 'Written by you', panel: <WrittenReviews /> },
        ]}
      />
    </div>
  );
}
