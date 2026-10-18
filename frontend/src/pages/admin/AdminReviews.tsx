import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminReviewsApi, type ReviewStatus } from '../../api/admin';
import { isApiError } from '../../api/errors';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { StarRating } from '../../components/ui/StarRating';
import { formatDate, formatEnumLabel } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';
import { ModerationDialog, type ModerationAction } from './components/ModerationDialog';
import { StatusBadge } from './components/StatusBadge';

const STATUS_OPTIONS: { value: ReviewStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'REMOVED', label: 'Removed' },
];

function availableActions(status: ReviewStatus): ModerationAction[] {
  if (status === 'PUBLISHED') return ['suspend', 'remove'];
  if (status === 'SUSPENDED') return ['restore', 'remove'];
  return [];
}

interface PendingDecision {
  id: string;
  label: string;
  action: ModerationAction;
}

export default function AdminReviews() {
  const [status, setStatus] = useState<ReviewStatus | ''>('');
  const [reportedOnly, setReportedOnly] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'reviews', 'queue', { status, reportedOnly, pageIndex }],
    queryFn: () => adminReviewsApi.search({ status: status || undefined, reportedOnly, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      switch (action) {
        case 'suspend':
          return adminReviewsApi.suspend(id, reason!);
        case 'restore':
          return adminReviewsApi.restore(id, reason);
        case 'remove':
          return adminReviewsApi.remove(id, reason!);
        default:
          throw new Error(`Unsupported action: ${action}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      setPending(null);
    },
  });

  return (
    <AdminLayout title="Reviews" description="Moderate reviews left by volunteers and organisations.">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="sm:w-56">
          <FormField label="Status" htmlFor="review-status-filter">
            <Select
              id="review-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as ReviewStatus | '');
                setPageIndex(0);
              }}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <Checkbox
          id="review-reported-only"
          label="Reported only"
          checked={reportedOnly}
          onChange={(event) => {
            setReportedOnly(event.target.checked);
            setPageIndex(0);
          }}
        />
      </div>

      {queueQuery.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}

      {queueQuery.isError && (
        <ErrorState description="We couldn't load the review queue." onRetry={() => queueQuery.refetch()} />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="Nothing waiting" description="No reviews match this filter." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <ul className="space-y-4">
            {queueQuery.data.items.map((review) => (
              <li key={review.id} data-testid="queue-row" className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink">
                      {review.authorDisplayName}
                      {review.subjectDisplayName && (
                        <span className="font-normal text-ink-muted"> → {review.subjectDisplayName}</span>
                      )}
                    </p>
                    <p className="text-xs text-ink-subtle">
                      {review.organisationName} · {review.opportunityTitle} ·{' '}
                      {formatEnumLabel(review.direction)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {review.reported && <Badge tone="warning">Reported</Badge>}
                    <StatusBadge status={review.status} />
                  </div>
                </div>

                {review.overallRating != null && (
                  <div className="mt-2">
                    <StarRating value={review.overallRating} label="Overall rating" size="sm" />
                  </div>
                )}

                {review.comment && <p className="mt-2 text-sm text-ink">{review.comment}</p>}
                {review.moderationReason && (
                  <p className="mt-2 text-xs text-ink-subtle">Moderation note: {review.moderationReason}</p>
                )}

                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-xs text-ink-subtle">{formatDate(review.createdAt)}</p>
                  <div className="flex flex-wrap gap-2">
                    {availableActions(review.status).map((action) => (
                      <Button
                        key={action}
                        size="sm"
                        variant={action === 'restore' ? 'primary' : 'secondary'}
                        onClick={() =>
                          setPending({ id: review.id, label: `${review.authorDisplayName}'s review`, action })
                        }
                      >
                        {action[0].toUpperCase() + action.slice(1)}
                      </Button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <Pagination
            className="mt-6"
            page={queueQuery.data.page + 1}
            totalPages={queueQuery.data.totalPages}
            onPageChange={(page) => setPageIndex(page - 1)}
          />
        </>
      )}

      <ModerationDialog
        action={pending?.action ?? null}
        itemLabel={pending?.label ?? ''}
        onClose={() => setPending(null)}
        onConfirm={async (reason) => {
          if (!pending) return;
          try {
            await decisionMutation.mutateAsync({ id: pending.id, action: pending.action, reason });
          } catch (error) {
            throw new Error(isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong.');
          }
        }}
      />
    </AdminLayout>
  );
}
