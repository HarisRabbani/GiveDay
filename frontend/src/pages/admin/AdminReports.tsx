import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminReportsApi, type AdminReportResponse, type ReportStatus } from '../../api/admin';
import { isApiError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';
import { formatDateTime } from '../../lib/utils';
import { AdminLayout } from './components/AdminLayout';
import { StatusBadge } from './components/StatusBadge';

const FILTER_OPTIONS: { value: ReportStatus | ''; label: string }[] = [
  { value: '', label: 'Open queue (open + investigating)' },
  { value: 'OPEN', label: 'Open' },
  { value: 'INVESTIGATING', label: 'Investigating' },
  { value: 'ACTIONED', label: 'Actioned' },
  { value: 'DISMISSED', label: 'Dismissed' },
];

const NEXT_STATUS_OPTIONS: { value: ReportStatus; label: string }[] = [
  { value: 'INVESTIGATING', label: 'Investigating' },
  { value: 'ACTIONED', label: 'Actioned' },
  { value: 'DISMISSED', label: 'Dismissed' },
  { value: 'OPEN', label: 'Open' },
];

function entityLink(report: AdminReportResponse): string | null {
  return report.entityType === 'OPPORTUNITY' ? `/opportunities/${report.entityId}` : null;
}

function UpdateStatusDialog({
  report,
  onClose,
  onSubmit,
}: {
  report: AdminReportResponse;
  onClose: () => void;
  onSubmit: (status: ReportStatus, adminNotes: string) => Promise<unknown>;
}) {
  const [status, setStatus] = useState<ReportStatus>(
    report.status === 'OPEN' ? 'INVESTIGATING' : report.status,
  );
  const [notes, setNotes] = useState(report.adminNotes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(status, notes);
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Update report status"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSubmit} loading={submitting} data-testid="confirm-moderation">
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="New status" htmlFor="report-status">
          <Select
            id="report-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as ReportStatus)}
          >
            {NEXT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          label="Admin notes"
          htmlFor="report-notes"
          description="Visible to other administrators only."
        >
          <Textarea
            id="report-notes"
            data-testid="moderation-reason"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
          />
        </FormField>
      </div>
    </Modal>
  );
}

export default function AdminReports() {
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const [pageIndex, setPageIndex] = useState(0);
  const [editing, setEditing] = useState<AdminReportResponse | null>(null);

  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['admin', 'reports', 'queue', { status, pageIndex }],
    queryFn: () => adminReportsApi.search({ status: status || undefined, page: pageIndex }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, next, adminNotes }: { id: string; next: ReportStatus; adminNotes: string }) =>
      adminReportsApi.updateStatus(id, { status: next, adminNotes: adminNotes || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'reports'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      setEditing(null);
    },
  });

  return (
    <AdminLayout title="Reports" description="User-submitted reports of content that may need attention.">
      <div className="mb-6 sm:w-72">
        <FormField label="Status" htmlFor="report-status-filter">
          <Select
            id="report-status-filter"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ReportStatus | '');
              setPageIndex(0);
            }}
          >
            {FILTER_OPTIONS.map((option) => (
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
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      )}

      {queueQuery.isError && (
        <ErrorState description="We couldn't load the report queue." onRetry={() => queueQuery.refetch()} />
      )}

      {queueQuery.data && queueQuery.data.items.length === 0 && (
        <EmptyState title="Nothing waiting" description="The queue is clear for this status." />
      )}

      {queueQuery.data && queueQuery.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[880px] text-left text-sm">
              <caption className="sr-only">Reports matching the selected status</caption>
              <thead className="bg-surface text-xs font-medium uppercase tracking-wide text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Reason
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reported item
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reporter
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reported
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {queueQuery.data.items.map((report) => {
                  const link = entityLink(report);
                  return (
                    <tr key={report.id} data-testid="queue-row" className="border-t border-border align-top">
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{report.reasonLabel}</p>
                        {report.details && <p className="mt-1 text-xs text-ink-subtle">{report.details}</p>}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {link ? (
                          <Link to={link} className="text-accent hover:underline">
                            {report.reportedEntitySummary}
                          </Link>
                        ) : (
                          report.reportedEntitySummary
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{report.reporterDisplayName}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={report.status} />
                        {report.handledByDisplayName && (
                          <p className="mt-1 text-xs text-ink-subtle">by {report.handledByDisplayName}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{formatDateTime(report.createdAt)}</td>
                      <td className="px-4 py-3">
                        <Button size="sm" onClick={() => setEditing(report)}>
                          Update status
                        </Button>
                      </td>
                    </tr>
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

      {editing && (
        <UpdateStatusDialog
          report={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (next, adminNotes) => {
            try {
              await statusMutation.mutateAsync({ id: editing.id, next, adminNotes });
            } catch (error) {
              throw new Error(isApiError(error) ? (error.detail ?? error.message) : 'Something went wrong.');
            }
          }}
        />
      )}
    </AdminLayout>
  );
}
