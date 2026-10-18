import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  availabilityPostsApi,
  type AvailabilityPostCardResponse,
  type AvailabilityPostSearchParams,
  type AvailabilityPostSort,
  type BudgetPreference,
  type EnvironmentPreference,
  type PhysicalPreference,
} from '../../api/availabilityPosts';
import { isApiError } from '../../api/errors';
import { invitationsApi } from '../../api/invitations';
import { opportunitiesApi } from '../../api/opportunities';
import { referenceApi } from '../../api/reference';
import { slotsApi } from '../../api/slots';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DateInput } from '../../components/ui/DateInput';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { MultiSelect } from '../../components/ui/MultiSelect';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { useOrgMembership, OrgLayout } from './OrgLayout';

const WEEKDAY_OPTIONS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '7', label: 'Sun' },
];

interface Filters {
  q: string;
  location: string;
  radiusKm: string;
  dateFrom: string;
  dateTo: string;
  weekdays: string[];
  activityTypeIds: string[];
  causeTypeIds: string[];
  budgetPreference: BudgetPreference | '';
  environmentPreference: EnvironmentPreference | '';
  physicalPreference: PhysicalPreference | '';
  postType: '' | 'INDIVIDUAL' | 'TEAM';
  sort: AvailabilityPostSort | '';
}

const EMPTY_FILTERS: Filters = {
  q: '',
  location: '',
  radiusKm: '',
  dateFrom: '',
  dateTo: '',
  weekdays: [],
  activityTypeIds: [],
  causeTypeIds: [],
  budgetPreference: '',
  environmentPreference: '',
  physicalPreference: '',
  postType: '',
  sort: '',
};

function weekdayLabel(days: number[]): string {
  if (days.length === 0) return 'Any day';
  const names = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return [...days]
    .sort()
    .map((day) => names[day])
    .join(', ');
}

interface InviteDialogState {
  post: AvailabilityPostCardResponse;
}

function InviteDialog({
  orgId,
  state,
  onClose,
}: {
  orgId: string;
  state: InviteDialogState;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [opportunityId, setOpportunityId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [message, setMessage] = useState('');

  const opportunitiesQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', 'APPROVED', 'invite-picker'],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, 'APPROVED', 0, 100),
  });

  const slotsQuery = useQuery({
    queryKey: ['opportunity', opportunityId, 'slots', 'public'],
    queryFn: () => slotsApi.listPublic(opportunityId),
    enabled: Boolean(opportunityId),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      invitationsApi.send({
        organisationId: orgId,
        opportunityId,
        availabilityPostId: state.post.id,
        slotId: slotId || undefined,
        message: message || undefined,
      }),
    onSuccess: () => {
      showToast({ title: 'Invitation sent', variant: 'success' });
      onClose();
    },
    onError: (error) =>
      showToast({
        title: 'Could not send invitation',
        description: isApiError(error)
          ? (error.detail ?? error.message)
          : 'Something went wrong. Please try again.',
        variant: 'error',
      }),
  });

  const opportunities = opportunitiesQuery.data?.items ?? [];

  return (
    <Modal
      open
      onClose={onClose}
      title={`Invite ${state.post.creator.displayName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={sendMutation.isPending}
            disabled={!opportunityId}
            onClick={() => sendMutation.mutate()}
          >
            Send invitation
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField label="Opportunity" htmlFor="invite-opportunity" required>
          <Select
            id="invite-opportunity"
            value={opportunityId}
            onChange={(event) => {
              setOpportunityId(event.target.value);
              setSlotId('');
            }}
          >
            <option value="">Choose an approved opportunity</option>
            {opportunities.map((opportunity) => (
              <option key={opportunity.id} value={opportunity.id}>
                {opportunity.title}
              </option>
            ))}
          </Select>
        </FormField>
        {opportunities.length === 0 && !opportunitiesQuery.isLoading && (
          <Alert variant="info">
            You need at least one approved opportunity before you can invite a volunteer.
          </Alert>
        )}
        {opportunityId && (
          <FormField
            label="Date (optional)"
            htmlFor="invite-slot"
            description="Suggest a specific date, or leave blank to let them choose."
          >
            <Select id="invite-slot" value={slotId} onChange={(event) => setSlotId(event.target.value)}>
              <option value="">No specific date</option>
              {(slotsQuery.data ?? []).map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.date} ({slot.startTime}&ndash;{slot.endTime})
                </option>
              ))}
            </Select>
          </FormField>
        )}
        <FormField label="Message (optional)" htmlFor="invite-message">
          <Textarea
            id="invite-message"
            rows={4}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </FormField>
      </div>
    </Modal>
  );
}

function VolunteerCard({ post, onInvite }: { post: AvailabilityPostCardResponse; onInvite: () => void }) {
  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-ink">{post.creator.displayName}</h3>
            <Badge tone={post.postType === 'TEAM' ? 'accent' : 'neutral'}>
              {post.postType === 'TEAM' ? 'Team' : 'Individual'}
            </Badge>
            {(post.companyName || post.teamName) && (
              <span className="text-sm text-ink-subtle">{post.companyName || post.teamName}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {post.locationLabel}
            {post.distanceKm != null && ` · ${post.distanceKm.toFixed(1)} km away`} &middot;{' '}
            {post.volunteerCount} volunteer
            {post.volunteerCount === 1 ? '' : 's'}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Available {post.availableFrom} to {post.availableTo} &middot; {weekdayLabel(post.weekdays)}
          </p>
          {post.introduction && <p className="mt-2 text-sm text-ink">{post.introduction}</p>}
          {(post.activityTypes.length > 0 || post.causeTypes.length > 0 || post.skills.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {post.activityTypes.map((activity) => (
                <Badge key={activity.id}>{activity.label}</Badge>
              ))}
              {post.causeTypes.map((cause) => (
                <Badge key={cause.id} tone="accent">
                  {cause.label}
                </Badge>
              ))}
              {post.skills.map((skill) => (
                <Badge key={skill} tone="neutral">
                  {skill}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <Button data-testid="invite-volunteer" size="sm" className="shrink-0" onClick={onInvite}>
          Invite
        </Button>
      </div>
    </Card>
  );
}

export default function OrgVolunteers() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const membership = useOrgMembership();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [inviteState, setInviteState] = useState<InviteDialogState | null>(null);

  const referenceQuery = useQuery({ queryKey: ['reference', 'all'], queryFn: referenceApi.all });

  const searchParams: AvailabilityPostSearchParams = {
    organisationId: orgId,
    q: filters.q || undefined,
    location: filters.location || undefined,
    radiusKm: filters.radiusKm ? Number(filters.radiusKm) : undefined,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    weekdays: filters.weekdays.length ? filters.weekdays.map(Number) : undefined,
    activityTypeIds: filters.activityTypeIds.length ? filters.activityTypeIds : undefined,
    causeTypeIds: filters.causeTypeIds.length ? filters.causeTypeIds : undefined,
    budgetPreference: filters.budgetPreference || undefined,
    environmentPreference: filters.environmentPreference || undefined,
    physicalPreference: filters.physicalPreference || undefined,
    postType: filters.postType || undefined,
    sort: filters.sort || undefined,
    page: page - 1,
    pageSize: 10,
  };

  const searchQuery = useQuery({
    queryKey: ['organisation', orgId, 'availability-posts', searchParams],
    queryFn: () => availabilityPostsApi.search(searchParams),
    enabled: Boolean(orgId) && membership?.verified !== false,
  });

  const notVerified =
    membership?.verified === false || (isApiError(searchQuery.error) && searchQuery.error.status === 403);

  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  return (
    <OrgLayout
      title="Find volunteers"
      description="Discover volunteers who have published their availability and invite them to an opportunity."
    >
      {notVerified ? (
        <Alert variant="warning" title="Verification required">
          Only verified organisations can discover volunteers. Submit your organisation for verification to
          unlock this page.
        </Alert>
      ) : (
        <>
          <Card className="mb-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Keyword" htmlFor="volunteer-q">
                <Input
                  id="volunteer-q"
                  value={filters.q}
                  onChange={(event) => updateFilter('q', event.target.value)}
                />
              </FormField>
              <FormField label="Location" htmlFor="volunteer-location">
                <Input
                  id="volunteer-location"
                  placeholder="Town, city or postcode"
                  value={filters.location}
                  onChange={(event) => updateFilter('location', event.target.value)}
                />
              </FormField>
              <FormField label="Radius (km)" htmlFor="volunteer-radius">
                <Input
                  id="volunteer-radius"
                  type="number"
                  min={1}
                  value={filters.radiusKm}
                  onChange={(event) => updateFilter('radiusKm', event.target.value)}
                />
              </FormField>
              <FormField label="Available from" htmlFor="volunteer-date-from">
                <DateInput
                  id="volunteer-date-from"
                  value={filters.dateFrom}
                  onChange={(event) => updateFilter('dateFrom', event.target.value)}
                />
              </FormField>
              <FormField label="Available to" htmlFor="volunteer-date-to">
                <DateInput
                  id="volunteer-date-to"
                  value={filters.dateTo}
                  onChange={(event) => updateFilter('dateTo', event.target.value)}
                />
              </FormField>
              <FormField label="Post type" htmlFor="volunteer-post-type">
                <Select
                  id="volunteer-post-type"
                  value={filters.postType}
                  onChange={(event) => updateFilter('postType', event.target.value as Filters['postType'])}
                >
                  <option value="">Individuals and teams</option>
                  <option value="INDIVIDUAL">Individuals only</option>
                  <option value="TEAM">Teams only</option>
                </Select>
              </FormField>
              <FormField label="Budget" htmlFor="volunteer-budget">
                <Select
                  id="volunteer-budget"
                  value={filters.budgetPreference}
                  onChange={(event) =>
                    updateFilter('budgetPreference', event.target.value as Filters['budgetPreference'])
                  }
                >
                  <option value="">Any</option>
                  <option value="FREE_ONLY">Free only</option>
                  <option value="WILLING_TO_PAY">Willing to pay</option>
                </Select>
              </FormField>
              <FormField label="Environment" htmlFor="volunteer-environment">
                <Select
                  id="volunteer-environment"
                  value={filters.environmentPreference}
                  onChange={(event) =>
                    updateFilter(
                      'environmentPreference',
                      event.target.value as Filters['environmentPreference'],
                    )
                  }
                >
                  <option value="">Any</option>
                  <option value="INDOOR">Indoor</option>
                  <option value="OUTDOOR">Outdoor</option>
                  <option value="MIXED">Mixed</option>
                  <option value="REMOTE">Remote</option>
                </Select>
              </FormField>
              <FormField label="Physical level" htmlFor="volunteer-physical">
                <Select
                  id="volunteer-physical"
                  value={filters.physicalPreference}
                  onChange={(event) =>
                    updateFilter('physicalPreference', event.target.value as Filters['physicalPreference'])
                  }
                >
                  <option value="">Any</option>
                  <option value="LIGHT">Light</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="DEMANDING">Demanding</option>
                </Select>
              </FormField>
              <FormField label="Sort by" htmlFor="volunteer-sort">
                <Select
                  id="volunteer-sort"
                  value={filters.sort}
                  onChange={(event) => updateFilter('sort', event.target.value as Filters['sort'])}
                >
                  <option value="">Soonest available</option>
                  <option value="DISTANCE">Distance</option>
                  <option value="NEWEST">Newest</option>
                  <option value="GROUP_SIZE">Group size</option>
                </Select>
              </FormField>
            </div>
            <MultiSelect
              legend="Days of the week"
              variant="chips"
              options={WEEKDAY_OPTIONS}
              values={filters.weekdays}
              onChange={(values) => updateFilter('weekdays', values)}
            />
            {referenceQuery.data && (
              <>
                <MultiSelect
                  legend="Activities"
                  variant="chips"
                  options={referenceQuery.data.activityTypes.map((activity) => ({
                    value: activity.id,
                    label: activity.label,
                  }))}
                  values={filters.activityTypeIds}
                  onChange={(values) => updateFilter('activityTypeIds', values)}
                />
                <MultiSelect
                  legend="Causes"
                  variant="chips"
                  options={referenceQuery.data.causeTypes.map((cause) => ({
                    value: cause.id,
                    label: cause.label,
                  }))}
                  values={filters.causeTypeIds}
                  onChange={(values) => updateFilter('causeTypeIds', values)}
                />
              </>
            )}
            <div className="flex justify-end">
              <Button
                variant="ghost"
                onClick={() => {
                  setFilters(EMPTY_FILTERS);
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            </div>
          </Card>

          {searchQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </div>
          )}

          {searchQuery.isError && !notVerified && (
            <ErrorState
              description="We couldn't search for volunteers."
              onRetry={() => searchQuery.refetch()}
            />
          )}

          {searchQuery.data && searchQuery.data.results.items.length === 0 && (
            <EmptyState title="No volunteers match these filters" description="Try widening your search." />
          )}

          {searchQuery.data && searchQuery.data.locationUnresolved && (
            <Alert variant="warning" className="mb-4">
              We couldn't recognise that location, so results aren't filtered by distance.
            </Alert>
          )}

          <div className="space-y-4">
            {searchQuery.data?.results.items.map((post) => (
              <VolunteerCard key={post.id} post={post} onInvite={() => setInviteState({ post })} />
            ))}
          </div>

          {searchQuery.data && (
            <Pagination
              page={page}
              totalPages={searchQuery.data.results.totalPages}
              onPageChange={setPage}
              className="mt-6"
            />
          )}
        </>
      )}

      {inviteState && <InviteDialog orgId={orgId} state={inviteState} onClose={() => setInviteState(null)} />}
    </OrgLayout>
  );
}
