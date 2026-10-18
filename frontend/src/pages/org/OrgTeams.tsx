import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { bookingsApi } from '../../api/bookings';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { OrgLayout } from './OrgLayout';

export default function OrgTeams() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const [page, setPage] = useState(1);

  const teamsQuery = useQuery({
    queryKey: ['organisation', orgId, 'upcoming-teams', page],
    queryFn: () => bookingsApi.upcomingTeams(orgId, page - 1, 20),
    enabled: Boolean(orgId),
  });

  const bookings = teamsQuery.data?.items ?? [];
  const groupedByDate = new Map<string, typeof bookings>();
  for (const booking of bookings) {
    const key = booking.slot.date;
    const group = groupedByDate.get(key) ?? [];
    group.push(booking);
    groupedByDate.set(key, group);
  }
  const dates = [...groupedByDate.keys()].sort();

  return (
    <OrgLayout title="Upcoming teams" description="Confirmed bookings coming up, grouped by date.">
      {teamsQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      )}

      {teamsQuery.isError && (
        <ErrorState description="We couldn't load upcoming teams." onRetry={() => teamsQuery.refetch()} />
      )}

      {teamsQuery.data && bookings.length === 0 && (
        <EmptyState
          title="Nothing confirmed yet"
          description="Accepted bookings for future dates will appear here, grouped by date."
        />
      )}

      <div className="space-y-8">
        {dates.map((date) => (
          <section key={date} aria-labelledby={`teams-${date}`}>
            <h2
              id={`teams-${date}`}
              className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-subtle"
            >
              {new Date(date).toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </h2>
            <div className="space-y-3">
              {groupedByDate.get(date)!.map((booking) => (
                <Card key={booking.id}>
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium text-ink">{booking.opportunity.title}</p>
                      <p className="text-sm text-ink-muted">
                        {booking.slot.startTime}&ndash;{booking.slot.endTime} &middot; party of{' '}
                        {booking.partySize} &middot; {booking.organiser.displayName}
                        {booking.companyName && ` · ${booking.companyName}`}
                        {booking.teamName && ` · ${booking.teamName}`}
                      </p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>

      {teamsQuery.data && (
        <Pagination
          page={page}
          totalPages={teamsQuery.data.totalPages}
          onPageChange={setPage}
          className="mt-6"
        />
      )}
    </OrgLayout>
  );
}
