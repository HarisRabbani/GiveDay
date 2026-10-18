import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { bookingsApi } from '../../api/bookings';
import { invitationsApi } from '../../api/invitations';
import { opportunitiesApi } from '../../api/opportunities';
import { organisationsApi } from '../../api/organisations';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { OrgLayout } from './OrgLayout';

const VERIFICATION_MESSAGE: Record<string, string> = {
  DRAFT: 'Submit your profile for verification to start publishing opportunities and discovering volunteers.',
  PENDING_VERIFICATION:
    'Your submission is with our review team. We will let you know as soon as a decision is made.',
  CHANGES_REQUESTED: 'A reviewer has asked for changes before this organisation can be verified.',
  REJECTED: 'This organisation was not verified. Review the notes and resubmit when ready.',
  SUSPENDED: 'This organisation has been suspended. Contact GiveDay support for details.',
};

function StatTile({ to, label, value, hint }: { to: string; label: string; value: number; hint?: string }) {
  return (
    <Link
      to={to}
      className="block rounded-lg border border-border bg-white p-5 shadow-card transition-colors hover:border-accent"
    >
      <p className="text-sm font-medium text-ink-muted">{label}</p>
      <p className="mt-2 text-3xl font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-subtle">{hint}</p>}
    </Link>
  );
}

export default function OrgDashboard() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const navigate = useNavigate();

  const organisationQuery = useQuery({
    queryKey: ['organisation', orgId],
    queryFn: () => organisationsApi.get(orgId),
    enabled: Boolean(orgId),
  });

  const pendingBookingsQuery = useQuery({
    queryKey: ['organisation', orgId, 'bookings', 'REQUESTED'],
    queryFn: () => bookingsApi.forOrganisation(orgId, { status: 'REQUESTED', pageSize: 5 }),
    enabled: Boolean(orgId),
  });

  const upcomingTeamsQuery = useQuery({
    queryKey: ['organisation', orgId, 'upcoming-teams', 'dashboard'],
    queryFn: () => bookingsApi.upcomingTeams(orgId, 0, 5),
    enabled: Boolean(orgId),
  });

  const needsReconfirmationQuery = useQuery({
    queryKey: ['organisation', orgId, 'opportunities', 'NEEDS_RECONFIRMATION'],
    queryFn: () => opportunitiesApi.listForOrganisation(orgId, 'NEEDS_RECONFIRMATION', 0, 5),
    enabled: Boolean(orgId),
  });

  const pendingInvitationsQuery = useQuery({
    queryKey: ['organisation', orgId, 'invitations', 'PENDING', 'dashboard'],
    queryFn: () => invitationsApi.forOrganisation(orgId, 'PENDING', 0, 5),
    enabled: Boolean(orgId),
  });

  const organisation = organisationQuery.data;
  const isVerified = organisation?.status === 'VERIFIED';

  return (
    <OrgLayout title="Dashboard" description="An overview of what needs your attention right now.">
      {organisationQuery.isLoading && <Skeleton className="h-20" />}

      {organisation && !isVerified && (
        <Alert
          variant="warning"
          title={`Verification status: ${organisation.status.replace(/_/g, ' ').toLowerCase()}`}
        >
          <p>{VERIFICATION_MESSAGE[organisation.status] ?? 'This organisation is not yet verified.'}</p>
          <p className="mt-2">
            Once verified, you can publish opportunities to public search and invite volunteers who have
            posted their availability.
          </p>
          {(organisation.status === 'DRAFT' ||
            organisation.status === 'CHANGES_REQUESTED' ||
            organisation.status === 'REJECTED') && (
            <Button size="sm" className="mt-3" onClick={() => navigate(`/org/${orgId}/verification`)}>
              Go to verification
            </Button>
          )}
        </Alert>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          to={`/org/${orgId}/bookings?status=REQUESTED`}
          label="Booking requests awaiting a reply"
          value={pendingBookingsQuery.data?.totalItems ?? 0}
        />
        <StatTile
          to={`/org/${orgId}/teams`}
          label="Upcoming confirmed teams"
          value={upcomingTeamsQuery.data?.totalItems ?? 0}
        />
        <StatTile
          to={`/org/${orgId}/freshness`}
          label="Opportunities needing reconfirmation"
          value={needsReconfirmationQuery.data?.totalItems ?? 0}
          hint="Unconfirmed listings stop appearing in search"
        />
        <StatTile
          to={`/org/${orgId}/invitations`}
          label="Invitations awaiting a response"
          value={pendingInvitationsQuery.data?.totalItems ?? 0}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Recent booking requests</h2>
            <Link to={`/org/${orgId}/bookings`} className="text-sm font-medium text-accent hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {pendingBookingsQuery.isLoading && <Skeleton className="h-12" />}
            {pendingBookingsQuery.data && pendingBookingsQuery.data.items.length === 0 && (
              <EmptyState title="No pending requests" description="New booking requests will appear here." />
            )}
            {pendingBookingsQuery.data?.items.map((booking) => (
              <div
                key={booking.id}
                className="flex items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{booking.opportunity.title}</p>
                  <p className="text-xs text-ink-subtle">
                    {booking.slot.date} &middot; party of {booking.partySize} &middot;{' '}
                    {booking.organiser.displayName}
                  </p>
                </div>
                <Badge tone="warning">Requested</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Opportunities needing reconfirmation</h2>
            <Link to={`/org/${orgId}/freshness`} className="text-sm font-medium text-accent hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {needsReconfirmationQuery.isLoading && <Skeleton className="h-12" />}
            {needsReconfirmationQuery.data && needsReconfirmationQuery.data.items.length === 0 && (
              <EmptyState title="All up to date" description="Nothing currently needs reconfirming." />
            )}
            {needsReconfirmationQuery.data?.items.map((opportunity) => (
              <div
                key={opportunity.id}
                className="flex items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <p className="truncate text-sm font-medium text-ink">{opportunity.title}</p>
                <Badge tone="danger">Reconfirm</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </OrgLayout>
  );
}
