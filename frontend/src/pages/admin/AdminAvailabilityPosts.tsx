import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminAvailabilityPostsApi, type AvailabilityPostStatus } from '../../api/admin';
import { isApiError } from '../../api/errors';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate, formatEnumLabel } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';
import { ModerationDialog, type ModerationAction } from './components/ModerationDialog';
import { StatusBadge } from './components/StatusBadge';

const STATUS_OPTIONS: { value: AvailabilityPostStatus; label: string }[] = [
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'ARCHIVED', label: 'Archived' },
];

function availableActions(status: AvailabilityPostStatus): ModerationAction[] {
  if (status === 'APPROVED') return ['suspend'];
  if (
    status === 'DRAFT' ||
    status === 'PENDING_APPROVAL' ||
    status === 'CHANGES_REQUESTED' ||
    status === 'REJECTED'
  ) {
    return ['approve', 'request-changes', 'reject'];
  }
  return [];
}

interface PendingDecision {
  id: string;
  label: string;
  action: ModerationAction;
}

export default function AdminAvailabilityPosts() {
  const [status, setStatus] = useState<AvailabilityPostStatus>('PENDING_APPROVAL');
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'availability-posts', 'queue', { status, pageIndex }],
    queryFn: () => adminAvailabilityPostsApi.search({ status, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      switch (action) {
        case 'approve':
          return adminAvailabilityPostsApi.approve(id, reason);
        case 'reject':
          return adminAvailabilityPostsApi.reject(id, reason!);
        case 'request-changes':
          return adminAvailabilityPostsApi.requestChanges(id, reason!);
        case 'suspend':
          return adminAvailabilityPostsApi.suspend(id, reason!);
        default:
          throw new Error(`Unsupported action: ${action}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'availability-posts'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      setPending(null);
    },
  });

  return (
    <AdminLayout
      title="Availability posts"
      description="Approval decisions for volunteer availability posts."
    >
      <div className="mb-6 sm:w-56">
        <FormField label="Status" htmlFor="availability-status-filter">
          <Select
            id="availability-status-filter"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as AvailabilityPostStatus);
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
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      )}

      {queueQuery.isError && (
        <ErrorState
          description="We couldn't load the availability post queue."
          onRetry={() => queueQuery.refetch()}
        />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="Nothing waiting" description="The queue is clear for this status." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[880px] text-left text-sm">
              <caption className="sr-only">Availability posts matching the selected status</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Volunteer
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Location
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Available
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Submitted
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {queueQuery.data.items.map((post) => {
                  const expanded = expandedId === post.id;
                  return (
                    <Fragment key={post.id}>
                      <tr data-testid="queue-row" className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="font-medium text-ink hover:text-accent hover:underline"
                            onClick={() => setExpandedId(expanded ? null : post.id)}
                            aria-expanded={expanded}
                          >
                            {post.creatorDisplayName}
                          </button>
                          <p className="text-xs text-ink-subtle">{post.volunteerCount} volunteer(s)</p>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{formatEnumLabel(post.postType)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={post.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {post.locationLabel ?? post.postcodeArea ?? 'Not given'}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {formatDate(post.availableFrom)} – {formatDate(post.availableTo)}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {formatDate(post.submittedAt, 'Not submitted')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {availableActions(post.status).map((action) => (
                              <Button
                                key={action}
                                size="sm"
                                variant={action === 'approve' ? 'primary' : 'secondary'}
                                data-testid={
                                  action === 'approve'
                                    ? 'approve-action'
                                    : action === 'reject'
                                      ? 'reject-action'
                                      : undefined
                                }
                                onClick={() =>
                                  setPending({
                                    id: post.id,
                                    label: `${post.creatorDisplayName}'s availability post`,
                                    action,
                                  })
                                }
                              >
                                {action === 'request-changes'
                                  ? 'Request changes'
                                  : action[0].toUpperCase() + action.slice(1)}
                              </Button>
                            ))}
                            {availableActions(post.status).length === 0 && (
                              <span className="text-xs text-ink-subtle">No actions available</span>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="border-t border-border bg-surface/60">
                          <td colSpan={7} className="px-4 py-4">
                            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                              <div>
                                <dt className="font-medium text-ink-subtle">Budget preference</dt>
                                <dd className="text-ink">{formatEnumLabel(post.budgetPreference)}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Environment preference</dt>
                                <dd className="text-ink">{formatEnumLabel(post.environmentPreference)}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Physical preference</dt>
                                <dd className="text-ink">{formatEnumLabel(post.physicalPreference)}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Travel radius</dt>
                                <dd className="text-ink">{post.travelRadiusKm} km</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Contact preference</dt>
                                <dd className="text-ink">{formatEnumLabel(post.contactPreference)}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Time window</dt>
                                <dd className="text-ink">
                                  {post.earliestStartTime ?? 'Any'} – {post.latestFinishTime ?? 'Any'}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="font-medium text-ink-subtle">Introduction</dt>
                                <dd className="whitespace-pre-line text-ink">
                                  {post.introduction ?? 'Not given'}
                                </dd>
                              </div>
                              {post.moderationReason && (
                                <div className="sm:col-span-2">
                                  <dt className="font-medium text-ink-subtle">Last moderation note</dt>
                                  <dd className="text-ink">{post.moderationReason}</dd>
                                </div>
                              )}
                            </dl>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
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
