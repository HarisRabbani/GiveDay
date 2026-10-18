import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  availabilityPostsApi,
  type AvailabilityPostResponse,
  type AvailabilityPostStatus,
} from '../../api/availabilityPosts';
import { isApiError } from '../../api/errors';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/layout/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { formatDate } from '../../lib/format';

const STATUS_LABELS: Record<AvailabilityPostStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Pending approval',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  SUSPENDED: 'Suspended',
  ARCHIVED: 'Archived',
};

const STATUS_TONES: Record<AvailabilityPostStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PENDING_APPROVAL: 'warning',
  CHANGES_REQUESTED: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  EXPIRED: 'neutral',
  SUSPENDED: 'danger',
  ARCHIVED: 'neutral',
};

function PostCard({ post }: { post: AvailabilityPostResponse }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const submitMutation = useMutation({
    mutationFn: () => availabilityPostsApi.submit(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['availability-posts', 'mine'] });
      showToast({ title: 'Sent for approval', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not submit',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const archiveMutation = useMutation({
    mutationFn: () => availabilityPostsApi.archive(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['availability-posts', 'mine'] });
      showToast({ title: 'Post archived', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not archive',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const canEdit = post.status === 'DRAFT' || post.status === 'CHANGES_REQUESTED';
  const canSubmit = canEdit;
  const canArchive = post.status !== 'ARCHIVED' && post.status !== 'EXPIRED';

  return (
    <Card data-testid="availability-post-row" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-ink">
            {post.postType === 'TEAM'
              ? post.teamName || post.companyName || 'Team availability'
              : 'Individual availability'}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {post.locationLabel} · {formatDate(post.availableFrom)} to {formatDate(post.availableTo)}
          </p>
        </div>
        <Badge tone={STATUS_TONES[post.status]}>{STATUS_LABELS[post.status]}</Badge>
      </div>

      {post.status === 'CHANGES_REQUESTED' && post.moderationReason && (
        <p className="rounded-lg bg-warning-light px-3 py-2 text-sm text-warning">{post.moderationReason}</p>
      )}
      {post.status === 'REJECTED' && post.moderationReason && (
        <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger">{post.moderationReason}</p>
      )}

      <div className="flex flex-wrap gap-2 text-xs text-ink-subtle">
        {post.activityTypes.map((a) => (
          <Badge key={a.id} tone="neutral">
            {a.label}
          </Badge>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {canEdit && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(`/my/availability-posts/${post.id}/edit`)}
          >
            Edit
          </Button>
        )}
        {canSubmit && (
          <Button
            size="sm"
            data-testid="submit-availability-post"
            loading={submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
          >
            Submit for approval
          </Button>
        )}
        {canArchive && (
          <Button
            size="sm"
            variant="ghost"
            loading={archiveMutation.isPending}
            onClick={() => archiveMutation.mutate()}
          >
            Archive
          </Button>
        )}
      </div>
    </Card>
  );
}

export default function AvailabilityPosts() {
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: ['availability-posts', 'mine', page],
    queryFn: () => availabilityPostsApi.mine(page),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your availability posts"
        description="Tell organisations when you or your team are free to help, without publishing your address."
        actions={
          <Button onClick={() => navigate('/my/availability-posts/new')}>New availability post</Button>
        }
      />

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your availability posts." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No availability posts yet"
          description="Create one so organisations searching for volunteers can find and invite you or your team."
          action={
            <Button onClick={() => navigate('/my/availability-posts/new')}>New availability post</Button>
          }
        />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-4">
          {query.data.items.map((post) => (
            <PostCard key={post.id} post={post} />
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
