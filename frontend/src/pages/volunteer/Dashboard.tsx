import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { bookingsApi } from '../../api/bookings';
import { conversationsApi } from '../../api/conversations';
import { invitationsApi } from '../../api/invitations';
import { notificationsApi } from '../../api/notifications';
import { profileApi } from '../../api/profile';
import { reviewsApi } from '../../api/reviews';
import { savedSearchesApi } from '../../api/savedSearches';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../lib/auth';
import { formatDate, formatTimeRange } from '../../lib/format';

function SectionCard({
  title,
  viewAllTo,
  children,
}: {
  title: string;
  viewAllTo: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <Link to={viewAllTo} className="text-sm font-medium text-accent hover:underline">
          View all
        </Link>
      </div>
      <div className="mt-4 space-y-3">{children}</div>
    </Card>
  );
}

/** Fields that meaningfully improve match quality and discoverability if filled in. */
function profileCompleteness(profile: {
  homeTown: string | null;
  postcodeArea: string | null;
  bio: string | null;
  skills: string | null;
  activityTypes: unknown[];
  causeTypes: unknown[];
}): { done: number; total: number; missing: string[] } {
  const checks: [boolean, string][] = [
    [Boolean(profile.homeTown), 'home town'],
    [Boolean(profile.postcodeArea), 'postcode area'],
    [Boolean(profile.bio), 'a short bio'],
    [Boolean(profile.skills), 'your skills'],
    [profile.activityTypes.length > 0, 'preferred activities'],
    [profile.causeTypes.length > 0, 'causes you care about'],
  ];
  return {
    done: checks.filter(([met]) => met).length,
    total: checks.length,
    missing: checks.filter(([met]) => !met).map(([, label]) => label),
  };
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { isOrganisationMember } = useAuth();

  const upcomingQuery = useQuery({
    queryKey: ['bookings', 'mine', { upcoming: true, pageSize: 3 }],
    queryFn: () => bookingsApi.mine({ upcoming: true, pageSize: 3 }),
  });
  const invitationsQuery = useQuery({
    queryKey: ['invitations', 'mine', 'PENDING'],
    queryFn: () => invitationsApi.mine('PENDING', 0, 5),
  });
  const conversationsQuery = useQuery({
    queryKey: ['conversations', 'list', 0],
    queryFn: () => conversationsApi.list(0, 5),
  });
  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'list', { unreadOnly: true, pageSize: 5 }],
    queryFn: () => notificationsApi.list({ unreadOnly: true, pageSize: 5 }),
  });
  const savedSearchesQuery = useQuery({
    queryKey: ['saved-searches', 'list'],
    queryFn: savedSearchesApi.list,
  });
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: profileApi.get });
  const pendingReviewsQuery = useQuery({ queryKey: ['reviews', 'pending'], queryFn: reviewsApi.pending });

  const isLoading =
    upcomingQuery.isLoading ||
    invitationsQuery.isLoading ||
    conversationsQuery.isLoading ||
    notificationsQuery.isLoading ||
    savedSearchesQuery.isLoading ||
    profileQuery.isLoading;

  const unreadConversations = conversationsQuery.data?.items.filter((c) => c.unreadCount > 0) ?? [];
  const alertSearches = savedSearchesQuery.data?.filter((s) => s.alertsEnabled) ?? [];
  const completeness = profileQuery.data ? profileCompleteness(profileQuery.data) : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Your dashboard"
        description="Everything happening with your volunteering, in one place."
      />

      {!isOrganisationMember && (
        <Alert variant="info" title="Running a charity or community group?">
          Set up your organisation to publish volunteering opportunities and manage booking requests.
          <div className="mt-3">
            <Button size="sm" variant="secondary" onClick={() => navigate('/org/new')}>
              Set up your organisation
            </Button>
          </div>
        </Alert>
      )}

      {completeness && completeness.done < completeness.total && (
        <Alert variant="info" title="Finish setting up your profile">
          Add {completeness.missing.join(', ')} to help organisations find you and match you to the right
          opportunities.
          <div className="mt-3">
            <Button size="sm" variant="secondary" onClick={() => navigate('/profile')}>
              Complete profile
            </Button>
          </div>
        </Alert>
      )}

      {isLoading && (
        <div className="grid gap-6 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      )}

      {!isLoading && (
        <div className="grid gap-6 sm:grid-cols-2">
          <SectionCard title="Upcoming bookings" viewAllTo="/my/bookings/upcoming">
            {upcomingQuery.data && upcomingQuery.data.items.length === 0 && (
              <EmptyState title="No upcoming bookings" description="Find an opportunity to get started." />
            )}
            {upcomingQuery.data?.items.map((booking) => (
              <div key={booking.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">{booking.opportunity.title}</p>
                <p className="mt-0.5 text-ink-muted">
                  {formatDate(booking.slot.date)} ·{' '}
                  {formatTimeRange(booking.slot.startTime, booking.slot.endTime)}
                </p>
              </div>
            ))}
          </SectionCard>

          <SectionCard title="Invitations awaiting a reply" viewAllTo="/my/invitations">
            {invitationsQuery.data && invitationsQuery.data.items.length === 0 && (
              <EmptyState
                title="No open invitations"
                description="Organisations you've shared availability with may invite you here."
              />
            )}
            {invitationsQuery.data?.items.map((invitation) => (
              <div key={invitation.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">{invitation.opportunity.title}</p>
                <p className="mt-0.5 text-ink-muted">from {invitation.organisation.name}</p>
              </div>
            ))}
          </SectionCard>

          <SectionCard title="Unread messages" viewAllTo="/messages">
            {unreadConversations.length === 0 && <EmptyState title="No unread messages" />}
            {unreadConversations.map((conversation) => (
              <Link
                key={conversation.id}
                to={`/messages/${conversation.id}`}
                className="block rounded-lg border border-border p-3 text-sm hover:border-accent"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-ink">{conversation.subject ?? 'Conversation'}</p>
                  <Badge tone="accent">{conversation.unreadCount}</Badge>
                </div>
                <p className="mt-0.5 line-clamp-1 text-ink-muted">{conversation.lastMessagePreview}</p>
              </Link>
            ))}
          </SectionCard>

          <SectionCard title="Notifications" viewAllTo="/notifications">
            {notificationsQuery.data && notificationsQuery.data.items.length === 0 && (
              <EmptyState title="You're all caught up" />
            )}
            {notificationsQuery.data?.items.map((notification) => (
              <div key={notification.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">{notification.title}</p>
                {notification.body && <p className="mt-0.5 text-ink-muted">{notification.body}</p>}
              </div>
            ))}
          </SectionCard>

          <SectionCard title="Saved searches with alerts on" viewAllTo="/my/saved-searches">
            {alertSearches.length === 0 && (
              <EmptyState
                title="No saved searches have alerts on"
                description="Turn on alerts to hear about new matches."
              />
            )}
            {alertSearches.map((search) => (
              <div key={search.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">{search.name}</p>
                <p className="mt-0.5 text-ink-muted">{search.locationLabel ?? 'Anywhere'}</p>
              </div>
            ))}
          </SectionCard>

          <SectionCard title="Awaiting your review" viewAllTo="/my/reviews">
            {pendingReviewsQuery.data && pendingReviewsQuery.data.length === 0 && (
              <EmptyState
                title="No reviews to write"
                description="After a booking finishes, you can leave a review here."
              />
            )}
            {pendingReviewsQuery.data?.map((pending) => (
              <div key={pending.bookingId} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">{pending.opportunity.title}</p>
                <p className="mt-0.5 text-ink-muted">
                  {pending.organisation.name} · {formatDate(pending.slotDate)}
                </p>
              </div>
            ))}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
