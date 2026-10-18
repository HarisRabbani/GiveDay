import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { bookingsApi } from '../../api/bookings';
import { PageHeader } from '../../components/layout/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { BookingCard } from './BookingCard';

export default function UpcomingBookings() {
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ['bookings', 'mine', { upcoming: true, page }],
    queryFn: () => bookingsApi.mine({ upcoming: true, page }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Upcoming bookings" description="Confirmed and requested places coming up." />

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your upcoming bookings." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState title="Nothing coming up" description="Find an opportunity to request your next place." />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-4">
          {query.data.items.map((booking) => (
            <BookingCard key={booking.id} booking={booking} showCalendarLink />
          ))}
          <Pagination
            page={page + 1}
            totalPages={query.data.totalPages}
            onPageChange={(p) => setPage(p - 1)}
          />
        </div>
      )}
    </div>
  );
}
