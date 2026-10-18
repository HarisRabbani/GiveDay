import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminOpportunitiesApi, type AdminOpportunityResponse } from '../../api/admin';
import { isApiError } from '../../api/errors';
import type { ModerationStatus } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';
import { ModerationDialog, type ModerationAction } from './components/ModerationDialog';
import { StatusBadge } from './components/StatusBadge';

const STATUS_OPTIONS: { value: ModerationStatus; label: string }[] = [
  { value: 'PENDING_APPROVAL', label: 'Pending approval' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'NEEDS_RECONFIRMATION', label: 'Needs reconfirmation' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'ARCHIVED', label: 'Archived' },
];

function availableActions(status: ModerationStatus): ModerationAction[] {
  if (status === 'APPROVED') return ['suspend', 'archive'];
  if (status === 'SUSPENDED' || status === 'ARCHIVED') return ['restore'];
  return ['approve', 'request-changes', 'reject'];
}

function formatCost(opportunity: AdminOpportunityResponse): string {
  switch (opportunity.costType) {
    case 'FREE':
      return 'Free';
    case 'OPTIONAL_DONATION':
      return 'Optional donation';
    case 'PER_PERSON':
      return opportunity.costAmount != null ? `£${opportunity.costAmount} per person` : 'Per person';
    case 'PER_GROUP':
      return opportunity.costAmount != null ? `£${opportunity.costAmount} per group` : 'Per group';
    default:
      return opportunity.costDescription ?? 'Other';
  }
}

interface PendingDecision {
  id: string;
  title: string;
  action: ModerationAction;
}

export default function AdminOpportunities() {
  const [status, setStatus] = useState<ModerationStatus>('PENDING_APPROVAL');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'opportunities', 'queue', { status, q, pageIndex }],
    queryFn: () => adminOpportunitiesApi.search({ status, q: q || undefined, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      switch (action) {
        case 'approve':
          return adminOpportunitiesApi.approve(id, reason);
        case 'reject':
          return adminOpportunitiesApi.reject(id, reason!);
        case 'request-changes':
          return adminOpportunitiesApi.requestChanges(id, reason!);
        case 'suspend':
          return adminOpportunitiesApi.suspend(id, reason!);
        case 'archive':
          return adminOpportunitiesApi.archive(id, reason);
        case 'restore':
          return adminOpportunitiesApi.restore(id, reason);
        default:
          throw new Error(`Unsupported action: ${action}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'opportunities'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] });
      setPending(null);
    },
  });

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setPageIndex(0);
    setQ(qInput);
  }

  return (
    <AdminLayout title="Opportunities" description="Approval decisions for volunteering opportunities.">
      <form onSubmit={handleSearchSubmit} className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="sm:w-56">
          <FormField label="Status" htmlFor="opp-status-filter">
            <Select
              id="opp-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as ModerationStatus);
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
        <div className="flex-1">
          <FormField label="Search" htmlFor="opp-search">
            <Input
              id="opp-search"
              type="search"
              placeholder="Search by title or organisation"
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
            />
          </FormField>
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {queueQuery.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      )}

      {queueQuery.isError && (
        <ErrorState
          description="We couldn't load the opportunity queue."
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
              <caption className="sr-only">Opportunities matching the selected status</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Title
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Organisation
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Location
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Slots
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
                {queueQuery.data.items.map((opp) => {
                  const expanded = expandedId === opp.id;
                  return (
                    <Fragment key={opp.id}>
                      <tr data-testid="queue-row" className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="font-medium text-ink hover:text-accent hover:underline"
                            onClick={() => setExpandedId(expanded ? null : opp.id)}
                            aria-expanded={expanded}
                          >
                            {opp.title}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 text-ink-muted">
                            <span>{opp.organisation.name}</span>
                            <StatusBadge status={opp.organisation.status} />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={opp.moderationStatus} />
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {opp.remote ? 'Remote' : (opp.city ?? 'Not given')}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{opp.slotCount}</td>
                        <td className="px-4 py-3 text-ink-muted">
                          {formatDate(opp.submittedAt, 'Not submitted')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {availableActions(opp.moderationStatus).map((action) => (
                              <Button
                                key={action}
                                size="sm"
                                variant={
                                  action === 'approve' || action === 'restore' ? 'primary' : 'secondary'
                                }
                                data-testid={
                                  action === 'approve'
                                    ? 'approve-action'
                                    : action === 'reject'
                                      ? 'reject-action'
                                      : undefined
                                }
                                onClick={() => setPending({ id: opp.id, title: opp.title, action })}
                              >
                                {action === 'request-changes'
                                  ? 'Request changes'
                                  : action[0].toUpperCase() + action.slice(1)}
                              </Button>
                            ))}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="border-t border-border bg-surface/60">
                          <td colSpan={7} className="px-4 py-4">
                            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                              <div className="sm:col-span-2">
                                <dt className="font-medium text-ink-subtle">Summary</dt>
                                <dd className="text-ink">{opp.summary}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Cost</dt>
                                <dd className="text-ink">{formatCost(opp)}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Group size</dt>
                                <dd className="text-ink">
                                  {opp.minGroupSize}–{opp.maxGroupSize}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Activities</dt>
                                <dd className="text-ink">{opp.activityTypes.join(', ') || 'None set'}</dd>
                              </div>
                              <div>
                                <dt className="font-medium text-ink-subtle">Causes</dt>
                                <dd className="text-ink">{opp.causeTypes.join(', ') || 'None set'}</dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="font-medium text-ink-subtle">Venue</dt>
                                <dd className="text-ink">
                                  {opp.venueName ?? (opp.remote ? 'Remote' : 'Not given')}
                                </dd>
                              </div>
                              {opp.moderationReason && (
                                <div className="sm:col-span-2">
                                  <dt className="font-medium text-ink-subtle">Last moderation note</dt>
                                  <dd className="text-ink">{opp.moderationReason}</dd>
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
        itemLabel={pending?.title ?? ''}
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
