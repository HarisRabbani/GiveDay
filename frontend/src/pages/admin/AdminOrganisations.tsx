import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminOrganisationsApi, type AdminOrganisationResponse } from '../../api/admin';
import type { OrganisationStatus } from '../../api/types';
import { isApiError } from '../../api/errors';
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

const STATUS_OPTIONS: { value: OrganisationStatus; label: string }[] = [
  { value: 'PENDING_VERIFICATION', label: 'Pending verification' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

function availableActions(status: OrganisationStatus): ModerationAction[] {
  if (status === 'VERIFIED') return ['suspend'];
  if (status === 'SUSPENDED') return ['restore'];
  return ['approve', 'request-changes', 'reject'];
}

interface PendingDecision {
  id: string;
  name: string;
  action: ModerationAction;
}

function OrganisationDetail({ id }: { id: string }) {
  const detailQuery = useQuery({
    queryKey: ['admin', 'organisations', id],
    queryFn: () => adminOrganisationsApi.get(id),
  });

  if (detailQuery.isLoading) return <Skeleton className="h-32" />;
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorState description="Couldn't load the full application." onRetry={() => detailQuery.refetch()} />
    );
  }

  const org = detailQuery.data;
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="font-medium text-ink-subtle">Charity number</dt>
        <dd className="text-ink">{org.charityNumber ?? 'Not given'}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Website</dt>
        <dd className="text-ink">
          {org.website ? (
            <a href={org.website} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              {org.website}
            </a>
          ) : (
            'Not given'
          )}
        </dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Contact email</dt>
        <dd className="text-ink">{org.publicEmail ?? 'Not given'}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Contact telephone</dt>
        <dd className="text-ink">{org.publicTelephone ?? 'Not given'}</dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="font-medium text-ink-subtle">Location</dt>
        <dd className="text-ink">
          {[org.addressLine1, org.addressLine2, org.city, org.postcode].filter(Boolean).join(', ') ||
            'Not given'}
        </dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="font-medium text-ink-subtle">Description</dt>
        <dd className="whitespace-pre-line text-ink">{org.description ?? 'Not given'}</dd>
      </div>
      {org.verificationNotes && (
        <div className="sm:col-span-2">
          <dt className="font-medium text-ink-subtle">Verification notes</dt>
          <dd className="whitespace-pre-line text-ink">{org.verificationNotes}</dd>
        </div>
      )}
      <div>
        <dt className="font-medium text-ink-subtle">Administrators</dt>
        <dd className="text-ink">{org.adminCount}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Submitted</dt>
        <dd className="text-ink">{formatDate(org.verificationSubmittedAt)}</dd>
      </div>
    </dl>
  );
}

export default function AdminOrganisations() {
  const [status, setStatus] = useState<OrganisationStatus>('PENDING_VERIFICATION');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'organisations', 'queue', { status, q, pageIndex }],
    queryFn: () => adminOrganisationsApi.search({ status, q: q || undefined, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      switch (action) {
        case 'approve':
          return adminOrganisationsApi.approve(id, reason);
        case 'reject':
          return adminOrganisationsApi.reject(id, reason!);
        case 'request-changes':
          return adminOrganisationsApi.requestChanges(id, reason!);
        case 'suspend':
          return adminOrganisationsApi.suspend(id, reason!);
        case 'restore':
          return adminOrganisationsApi.restore(id, reason);
        default:
          throw new Error(`Unsupported action: ${action}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'organisations'] });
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
    <AdminLayout title="Organisations" description="Verification decisions and account-level moderation.">
      <form onSubmit={handleSearchSubmit} className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="sm:w-56">
          <FormField label="Status" htmlFor="org-status-filter">
            <Select
              id="org-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as OrganisationStatus);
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
          <FormField label="Search" htmlFor="org-search">
            <Input
              id="org-search"
              type="search"
              placeholder="Search by name"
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
          description="We couldn't load the organisation queue."
          onRetry={() => queueQuery.refetch()}
        />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="Nothing waiting" description="The queue is clear for this status." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="sr-only">Organisations matching the selected status</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Name
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Submitted
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Admins
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {queueQuery.data.items.map((org: AdminOrganisationResponse) => {
                  const expanded = expandedId === org.id;
                  return (
                    <Fragment key={org.id}>
                      <tr data-testid="queue-row" className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="font-medium text-ink hover:text-accent hover:underline"
                            onClick={() => setExpandedId(expanded ? null : org.id)}
                            aria-expanded={expanded}
                          >
                            {org.name}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {org.organisationType.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={org.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {formatDate(org.verificationSubmittedAt, 'Not submitted')}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{org.adminCount}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {availableActions(org.status).map((action) => (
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
                                onClick={() => setPending({ id: org.id, name: org.name, action })}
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
                          <td colSpan={6} className="px-4 py-4">
                            <OrganisationDetail id={org.id} />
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
        itemLabel={pending?.name ?? ''}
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
