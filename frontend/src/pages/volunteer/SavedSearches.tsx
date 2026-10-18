import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { isApiError } from '../../api/errors';
import { savedSearchesApi, savedSearchToQuery, type SavedSearchResponse } from '../../api/savedSearches';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';
import { formatDate } from '../../lib/format';

const TIME_OF_DAY_LABELS: Record<string, string> = {
  MORNING: 'Mornings',
  AFTERNOON: 'Afternoons',
  EVENING: 'Evenings',
  FULL_DAY: 'Full day',
};

/** Renders the saved filter values as plain sentences, rather than the raw query it runs. */
function summarise(search: SavedSearchResponse): string[] {
  const lines: string[] = [];
  if (search.textQuery) lines.push(`Matching “${search.textQuery}”`);
  lines.push(
    search.locationLabel
      ? `Near ${search.locationLabel}${search.radiusKm ? ` (within ${search.radiusKm} km)` : ''}`
      : 'Anywhere',
  );
  if (search.dateFrom || search.dateTo) {
    lines.push(
      `${search.dateFrom ? formatDate(search.dateFrom) : 'Any date'} to ${search.dateTo ? formatDate(search.dateTo) : 'any date'}`,
    );
  }
  if (search.timeOfDay) lines.push(TIME_OF_DAY_LABELS[search.timeOfDay] ?? search.timeOfDay);
  if (search.groupSize) lines.push(`Group size ${search.groupSize}`);
  if (search.costFilter)
    lines.push(
      search.costFilter === 'FREE'
        ? 'Free only'
        : search.costFilter === 'PAID'
          ? 'Paid'
          : 'Optional donation',
    );
  if (search.environment)
    lines.push(search.environment.charAt(0) + search.environment.slice(1).toLowerCase());
  if (search.physicalLevel) lines.push(search.physicalLevel.label);
  if (search.corporateFriendly) lines.push('Corporate-friendly');
  if (search.wheelchairAccessible) lines.push('Wheelchair accessible');
  if (search.dbsRequired === false) lines.push('No DBS check required');
  if (search.remoteOnly) lines.push('Remote only');
  if (search.activityTypes.length > 0) lines.push(search.activityTypes.map((a) => a.label).join(', '));
  if (search.causeTypes.length > 0) lines.push(search.causeTypes.map((c) => c.label).join(', '));
  return lines;
}

export default function SavedSearches() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [renaming, setRenaming] = useState<SavedSearchResponse | null>(null);
  // Stable identity: Modal's focus-trap effect re-runs whenever `onClose` changes, which would
  // otherwise steal focus back to the dialog's close button on every keystroke in the name input.
  const closeRenameModal = useCallback(() => setRenaming(null), []);
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState<SavedSearchResponse | null>(null);

  const query = useQuery({ queryKey: ['saved-searches', 'list'], queryFn: savedSearchesApi.list });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['saved-searches'] });
  }

  const renameMutation = useMutation({
    mutationFn: ({ search, name }: { search: SavedSearchResponse; name: string }) =>
      savedSearchesApi.update(search.id, { ...toRequest(search), name }),
    onSuccess: () => {
      invalidate();
      setRenaming(null);
      showToast({ title: 'Saved search renamed', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not rename',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const toggleAlertsMutation = useMutation({
    mutationFn: (search: SavedSearchResponse) =>
      savedSearchesApi.update(search.id, { ...toRequest(search), alertsEnabled: !search.alertsEnabled }),
    onSuccess: invalidate,
    onError: (error) =>
      showToast({
        title: 'Could not update alerts',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => savedSearchesApi.delete(id),
    onSuccess: () => {
      invalidate();
      setDeleting(null);
      showToast({ title: 'Saved search deleted', variant: 'success' });
    },
    onError: (error) =>
      showToast({
        title: 'Could not delete',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Saved searches"
        description="Re-run a search any time, or turn on alerts for new matches."
      />

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your saved searches." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.length === 0 && (
        <EmptyState
          title="No saved searches"
          description="Save a search from the opportunities page to find it here."
        />
      )}

      {query.data && query.data.length > 0 && (
        <div className="space-y-4">
          {query.data.map((search) => (
            <Card key={search.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">{search.name}</h2>
                <Switch
                  checked={search.alertsEnabled}
                  onChange={() => toggleAlertsMutation.mutate(search)}
                  label="Email alerts for new matches"
                />
              </div>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
                {summarise(search).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" onClick={() => navigate(`/opportunities?${savedSearchToQuery(search)}`)}>
                  Run search
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setRenaming(search);
                    setNewName(search.name);
                  }}
                >
                  Rename
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDeleting(search)}>
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(renaming)}
        onClose={closeRenameModal}
        title="Rename saved search"
        footer={
          <>
            <Button variant="secondary" onClick={closeRenameModal}>
              Cancel
            </Button>
            <Button
              loading={renameMutation.isPending}
              disabled={!newName.trim()}
              onClick={() => renaming && renameMutation.mutate({ search: renaming, name: newName.trim() })}
            >
              Save
            </Button>
          </>
        }
      >
        <FormField label="Name" required>
          <Input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={120} />
        </FormField>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this saved search?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending}
              onClick={() => deleting && deleteMutation.mutate(deleting.id)}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          “{deleting?.name}” will be removed, and you'll no longer get alerts for it. This can't be undone.
        </p>
      </Modal>
    </div>
  );
}

function toRequest(search: SavedSearchResponse) {
  return {
    name: search.name,
    textQuery: search.textQuery ?? undefined,
    locationLabel: search.locationLabel ?? undefined,
    latitude: search.latitude ?? undefined,
    longitude: search.longitude ?? undefined,
    radiusKm: search.radiusKm ?? undefined,
    dateFrom: search.dateFrom ?? undefined,
    dateTo: search.dateTo ?? undefined,
    timeOfDay: search.timeOfDay ?? undefined,
    groupSize: search.groupSize ?? undefined,
    costFilter: search.costFilter ?? undefined,
    environment: search.environment ?? undefined,
    physicalLevelCode: search.physicalLevel?.code,
    corporateFriendly: search.corporateFriendly ?? undefined,
    wheelchairAccessible: search.wheelchairAccessible ?? undefined,
    dbsRequired: search.dbsRequired ?? undefined,
    remoteOnly: search.remoteOnly ?? undefined,
    minDurationMinutes: search.minDurationMinutes ?? undefined,
    maxDurationMinutes: search.maxDurationMinutes ?? undefined,
    activityTypeIds: search.activityTypes.map((a) => a.id),
    causeTypeIds: search.causeTypes.map((c) => c.id),
    alertsEnabled: search.alertsEnabled,
  };
}
