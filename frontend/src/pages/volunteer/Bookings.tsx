import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { bookingsApi } from '../../api/bookings';
import type { BookingStatus } from '../../api/types';
import { PageHeader } from '../../components/layout/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { BookingCard } from './BookingCard';

const STATUS_OPTIONS: { value: BookingStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'REQUESTED', label: 'Requested' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'DECLINED', label: 'Declined' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'NO_SHOW', label: 'No-show' },
];

export default function Bookings() {
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ['bookings', 'mine', { status: status || undefined, page }],
    queryFn: () => bookingsApi.mine({ status: status || undefined, page }),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Your bookings" description="Every request you've made, and its current status." />

      <div className="max-w-xs">
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as BookingStatus | '');
            setPage(0);
          }}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your bookings." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState title="No bookings found" description="Requests you make for a place will appear here." />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-4">
          {query.data.items.map((booking) => (
            <BookingCard key={booking.id} booking={booking} />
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
