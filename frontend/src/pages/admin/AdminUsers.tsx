import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminUsersApi, type AccountStatus } from '../../api/admin';
import { isApiError } from '../../api/errors';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate, formatDateTime, formatEnumLabel } from '../../lib/utils';
import { useAuth } from '../../lib/auth';
import { AdminLayout } from './components/AdminLayout';
import { ModerationDialog, type ModerationAction } from './components/ModerationDialog';
import { StatusBadge } from './components/StatusBadge';

const STATUS_OPTIONS: { value: AccountStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'DISABLED', label: 'Disabled' },
];

interface PendingDecision {
  id: string;
  label: string;
  action: ModerationAction;
}

function UserDetail({ id }: { id: string }) {
  const detailQuery = useQuery({ queryKey: ['admin', 'users', id], queryFn: () => adminUsersApi.get(id) });

  if (detailQuery.isLoading) return <Skeleton className="h-28" />;
  if (detailQuery.isError || !detailQuery.data) {
    return <ErrorState description="Couldn't load this account." onRetry={() => detailQuery.refetch()} />;
  }

  const user = detailQuery.data;
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="font-medium text-ink-subtle">Telephone</dt>
        <dd className="text-ink">{user.telephone ?? 'Not given'}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Email verified</dt>
        <dd className="text-ink">{user.emailVerified ? 'Yes' : 'No'}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Bookings made</dt>
        <dd className="text-ink">{user.bookingsCount}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Opportunities created</dt>
        <dd className="text-ink">{user.opportunitiesCreatedCount}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Reports filed</dt>
        <dd className="text-ink">{user.reportsFiledCount}</dd>
      </div>
      <div>
        <dt className="font-medium text-ink-subtle">Last signed in</dt>
        <dd className="text-ink">{formatDateTime(user.lastLoginAt, 'Never')}</dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="font-medium text-ink-subtle">Organisations</dt>
        <dd className="text-ink">
          {user.organisations.length === 0 ? (
            'None'
          ) : (
            <ul className="mt-1 space-y-1">
              {user.organisations.map((org) => (
                <li key={org.id} className="flex items-center gap-2">
                  <span>{org.name}</span>
                  <Badge tone="neutral">{formatEnumLabel(org.orgRole)}</Badge>
                  <Badge tone="neutral">{formatEnumLabel(org.status)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </div>
    </dl>
  );
}

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const [status, setStatus] = useState<AccountStatus | ''>('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDecision | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'users', 'queue', { status, q, pageIndex }],
    queryFn: () => adminUsersApi.search({ status: status || undefined, q: q || undefined, page: pageIndex }),
  });

  const decisionMutation = useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: ModerationAction; reason?: string }) => {
      if (action === 'suspend') return adminUsersApi.suspend(id, reason!);
      if (action === 'reactivate') return adminUsersApi.reactivate(id, reason);
      throw new Error(`Unsupported action: ${action}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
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
    <AdminLayout title="Users" description="Search accounts, review activity and manage suspensions.">
      <form onSubmit={handleSearchSubmit} className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <FormField label="Search" htmlFor="user-search" description="By email or display name">
            <Input
              id="user-search"
              type="search"
              placeholder="jane@example.com or Jane Smith"
              value={qInput}
              onChange={(event) => setQInput(event.target.value)}
            />
          </FormField>
        </div>
        <div className="sm:w-56">
          <FormField label="Status" htmlFor="user-status-filter">
            <Select
              id="user-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AccountStatus | '');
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
        <ErrorState description="We couldn't load accounts." onRetry={() => queueQuery.refetch()} />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="No accounts found" description="Try a different search or status." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[800px] text-left text-sm">
              <caption className="sr-only">Accounts matching the search</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Name
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Email
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Roles
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Joined
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {queueQuery.data.items.map((user) => {
                  const expanded = expandedId === user.id;
                  const isSelf = currentUser?.id === user.id;
                  return (
                    <Fragment key={user.id}>
                      <tr data-testid="queue-row" className="border-t border-border align-top">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="font-medium text-ink hover:text-accent hover:underline"
                            onClick={() => setExpandedId(expanded ? null : user.id)}
                            aria-expanded={expanded}
                          >
                            {user.displayName}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{user.email}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {user.platformRoles.map((role) => (
                              <Badge key={role} tone="neutral">
                                {formatEnumLabel(role)}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={user.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{formatDate(user.createdAt)}</td>
                        <td className="px-4 py-3">
                          {isSelf ? (
                            <span className="text-xs text-ink-subtle">This is your account</span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {user.status === 'ACTIVE' && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    setPending({ id: user.id, label: user.displayName, action: 'suspend' })
                                  }
                                >
                                  Suspend
                                </Button>
                              )}
                              {user.status === 'SUSPENDED' && (
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    setPending({ id: user.id, label: user.displayName, action: 'reactivate' })
                                  }
                                >
                                  Reactivate
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="border-t border-border bg-surface/60">
                          <td colSpan={6} className="px-4 py-4">
                            <UserDetail id={user.id} />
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
