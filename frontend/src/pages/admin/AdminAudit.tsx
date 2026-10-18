import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminAuditApi } from '../../api/admin';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDateTime, formatEnumLabel } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';

const ENTITY_TYPE_OPTIONS = [
  { value: '', label: 'All entity types' },
  { value: 'ORGANISATION', label: 'Organisation' },
  { value: 'OPPORTUNITY', label: 'Opportunity' },
  { value: 'AVAILABILITY_POST', label: 'Availability post' },
  { value: 'MEDIA_ASSET', label: 'Media' },
  { value: 'REVIEW', label: 'Review' },
  { value: 'USER', label: 'User' },
];

export default function AdminAudit() {
  const [entityType, setEntityType] = useState('');
  const [entityIdInput, setEntityIdInput] = useState('');
  const [adminUserIdInput, setAdminUserIdInput] = useState('');
  const [filters, setFilters] = useState({ entityId: '', adminUserId: '' });
  const [pageIndex, setPageIndex] = useState(0);

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit', { entityType, ...filters, pageIndex }],
    queryFn: () =>
      adminAuditApi.search({
        entityType: entityType || undefined,
        entityId: filters.entityId || undefined,
        adminUserId: filters.adminUserId || undefined,
        page: pageIndex,
      }),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPageIndex(0);
    setFilters({ entityId: entityIdInput.trim(), adminUserId: adminUserIdInput.trim() });
  }

  return (
    <AdminLayout title="Audit trail" description="Every moderation decision, who made it and why.">
      <form onSubmit={handleSubmit} className="mb-6 grid gap-4 sm:grid-cols-3 sm:items-end">
        <FormField label="Entity type" htmlFor="audit-entity-type">
          <Select
            id="audit-entity-type"
            value={entityType}
            onChange={(event) => {
              setEntityType(event.target.value);
              setPageIndex(0);
            }}
          >
            {ENTITY_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Entity ID" htmlFor="audit-entity-id" description="Filter to one item">
          <Input
            id="audit-entity-id"
            value={entityIdInput}
            onChange={(event) => setEntityIdInput(event.target.value)}
            placeholder="UUID"
          />
        </FormField>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <FormField label="Administrator ID" htmlFor="audit-admin-id">
              <Input
                id="audit-admin-id"
                value={adminUserIdInput}
                onChange={(event) => setAdminUserIdInput(event.target.value)}
                placeholder="UUID"
              />
            </FormField>
          </div>
          <Button type="submit" variant="secondary">
            Filter
          </Button>
        </div>
      </form>

      {auditQuery.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      )}

      {auditQuery.isError && (
        <ErrorState description="We couldn't load the audit trail." onRetry={() => auditQuery.refetch()} />
      )}

      {auditQuery.data && auditQuery.data.items.length === 0 && (
        <EmptyState
          title="No matching entries"
          description="Nothing has been recorded for this filter yet."
        />
      )}

      {auditQuery.data && auditQuery.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[880px] text-left text-sm">
              <caption className="sr-only">Moderation audit entries</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    When
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Administrator
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Entity
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Transition
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {auditQuery.data.items.map((entry) => (
                  <tr key={entry.id} className="border-t border-border align-top">
                    <td className="px-4 py-3 text-ink-muted">{formatDateTime(entry.createdAt)}</td>
                    <td className="px-4 py-3 text-ink">{entry.adminDisplayName}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {formatEnumLabel(entry.entityType)}
                      <span className="block font-mono text-xs text-ink-subtle">{entry.entityId}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="accent">{formatEnumLabel(entry.action)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {entry.previousState ? formatEnumLabel(entry.previousState) : '—'} →{' '}
                      {entry.newState ? formatEnumLabel(entry.newState) : '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{entry.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            className="mt-6"
            page={auditQuery.data.page + 1}
            totalPages={auditQuery.data.totalPages}
            onPageChange={(page) => setPageIndex(page - 1)}
          />
        </>
      )}
    </AdminLayout>
  );
}
