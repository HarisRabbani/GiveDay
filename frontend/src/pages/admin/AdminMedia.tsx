import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminMediaApi, type AdminMediaResponse } from '../../api/admin';
import { isApiError } from '../../api/errors';
import type { MediaModerationStatus } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';
import { ModerationDialog, type ModerationAction } from './components/ModerationDialog';
import { StatusBadge } from './components/StatusBadge';

const STATUS_OPTIONS: { value: MediaModerationStatus; label: string }[] = [
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface PendingDecision {
  id: string;
  label: string;
  action: ModerationAction;
}

function MediaCard({
  media,
  onDecide,
}: {
  media: AdminMediaResponse;
  onDecide: (action: ModerationAction) => void;
}) {
  return (
    <Card data-testid="queue-row" className="flex flex-col gap-3">
      <div className="aspect-video overflow-hidden rounded-lg bg-surface">
        <img
          src={media.thumbnailUrl}
          alt={`Upload by ${media.uploaderDisplayName ?? 'a deleted account'}`}
          className="h-full w-full object-cover"
        />
      </div>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-ink">{media.uploaderDisplayName ?? 'Unknown uploader'}</p>
          <p className="text-xs text-ink-subtle">
            {media.width && media.height ? `${media.width}×${media.height} · ` : ''}
            {formatSize(media.sizeBytes)}
          </p>
          <p className="text-xs text-ink-subtle">Uploaded {formatDate(media.createdAt)}</p>
        </div>
        <StatusBadge status={media.moderationStatus} />
      </div>
      {media.moderationReason && <p className="text-xs text-ink-subtle">Reason: {media.moderationReason}</p>}
      {media.moderationStatus === 'PENDING_APPROVAL' && (
        <div className="flex gap-2">
          <Button size="sm" data-testid="approve-action" onClick={() => onDecide('approve')}>
            Approve
          </Button>
          <Button
            size="sm"
            variant="secondary"
            data-testid="reject-action"
            onClick={() => onDecide('reject')}
          >
            Reject
          </Button>
        </div>
      )}
    </Card>
  );
}

export default function AdminMedia() {
  const [status, setStatus] = useState<MediaModerationStatus>('PENDING_APPROVAL');
  const [pageIndex, setPageIndex] = useState(0);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'media', 'queue', { status, pageIndex }],
    queryFn: () => adminMediaApi.search({ status, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      if (action === 'approve') return adminMediaApi.approve(id, reason);
      if (action === 'reject') return adminMediaApi.reject(id, reason!);
      throw new Error(`Unsupported action: ${action}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'media'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      setPending(null);
    },
  });

  return (
    <AdminLayout title="Media" description="Approve or reject uploaded images before they go live.">
      <div className="mb-6 sm:w-56">
        <FormField label="Status" htmlFor="media-status-filter">
          <Select
            id="media-status-filter"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as MediaModerationStatus);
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

      {queueQuery.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      )}

      {queueQuery.isError && (
        <ErrorState description="We couldn't load the media queue." onRetry={() => queueQuery.refetch()} />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="Nothing waiting" description="The queue is clear for this status." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {queueQuery.data.items.map((media) => (
              <MediaCard
                key={media.id}
                media={media}
                onDecide={(action) =>
                  setPending({
                    id: media.id,
                    label: `${media.uploaderDisplayName ?? 'this'}'s upload`,
                    action,
                  })
                }
              />
            ))}
          </div>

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
