import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminOverviewApi, type AdminOverviewResponse } from '../../api/admin';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { AdminLayout } from './components/AdminLayout';

interface StatDefinition {
  key: string;
  label: string;
  value: (data: AdminOverviewResponse) => number;
  to?: string;
  /** Pending-queue stats are flagged when non-zero, without being alarming about it. */
  attention?: boolean;
}

const GROUPS: { title: string; stats: StatDefinition[] }[] = [
  {
    title: 'Needs your attention',
    stats: [
      {
        key: 'organisations-pending',
        label: 'Organisations awaiting verification',
        value: (d) => d.organisationsPendingVerification,
        to: '/admin/organisations',
        attention: true,
      },
      {
        key: 'opportunities-pending',
        label: 'Opportunities awaiting approval',
        value: (d) => d.opportunitiesPendingApproval,
        to: '/admin/opportunities',
        attention: true,
      },
      {
        key: 'availability-posts-pending',
        label: 'Availability posts awaiting approval',
        value: (d) => d.availabilityPostsPendingApproval,
        to: '/admin/availability-posts',
        attention: true,
      },
      {
        key: 'media-pending',
        label: 'Media awaiting approval',
        value: (d) => d.mediaPendingApproval,
        to: '/admin/media',
        attention: true,
      },
      {
        key: 'open-reports',
        label: 'Open reports',
        value: (d) => d.openReports,
        to: '/admin/reports',
        attention: true,
      },
    ],
  },
  {
    title: 'Users',
    stats: [
      { key: 'total-users', label: 'Total users', value: (d) => d.totalUsers, to: '/admin/users' },
      { key: 'active-users', label: 'Active users', value: (d) => d.activeUsers, to: '/admin/users' },
    ],
  },
  {
    title: 'Organisations & opportunities',
    stats: [
      {
        key: 'total-organisations',
        label: 'Total organisations',
        value: (d) => d.totalOrganisations,
        to: '/admin/organisations',
      },
      {
        key: 'verified-organisations',
        label: 'Verified organisations',
        value: (d) => d.verifiedOrganisations,
        to: '/admin/organisations',
      },
      {
        key: 'total-opportunities',
        label: 'Total opportunities',
        value: (d) => d.totalOpportunities,
        to: '/admin/opportunities',
      },
      {
        key: 'approved-opportunities',
        label: 'Approved opportunities',
        value: (d) => d.approvedOpportunities,
        to: '/admin/opportunities',
      },
    ],
  },
  {
    title: 'Activity',
    stats: [
      { key: 'upcoming-bookings', label: 'Upcoming bookings', value: (d) => d.upcomingBookings },
      { key: 'bookings-this-month', label: 'Bookings this month', value: (d) => d.bookingsThisMonth },
      {
        key: 'reviews-published',
        label: 'Published reviews',
        value: (d) => d.reviewsPublished,
        to: '/admin/reviews',
      },
    ],
  },
];

function StatCard({ stat, data }: { stat: StatDefinition; data: AdminOverviewResponse }) {
  const value = stat.value(data);
  const flagged = Boolean(stat.attention && value > 0);

  const content = (
    <Card
      className={
        flagged
          ? 'border-warning-light bg-warning-light/40 transition-colors hover:border-warning'
          : 'transition-colors hover:border-accent'
      }
    >
      <p className="text-sm font-medium text-ink-muted">{stat.label}</p>
      <p className={`mt-2 text-3xl font-semibold ${flagged ? 'text-warning' : 'text-ink'}`}>{value}</p>
    </Card>
  );

  return (
    <li data-testid={`admin-stat-${stat.key}`}>
      {stat.to ? (
        <Link to={stat.to} className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-accent">
          {content}
        </Link>
      ) : (
        content
      )}
    </li>
  );
}

function StatGroupSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-24" />
      ))}
    </div>
  );
}

export default function AdminHome(): ReactNode {
  const overviewQuery = useQuery({ queryKey: ['admin', 'overview'], queryFn: adminOverviewApi.get });

  return (
    <AdminLayout title="Overview" description="Platform-wide moderation queues and activity at a glance.">
      {overviewQuery.isLoading && (
        <div className="space-y-8">
          <StatGroupSkeleton />
          <StatGroupSkeleton />
        </div>
      )}

      {overviewQuery.isError && (
        <ErrorState
          description="We couldn't load the platform overview."
          onRetry={() => overviewQuery.refetch()}
        />
      )}

      {overviewQuery.data && (
        <div className="space-y-8">
          {GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={`overview-${group.title}`}>
              <h2
                id={`overview-${group.title}`}
                className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-subtle"
              >
                {group.title}
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.stats.map((stat) => (
                  <StatCard key={stat.key} stat={stat} data={overviewQuery.data} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
