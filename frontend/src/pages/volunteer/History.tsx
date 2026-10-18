import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { bookingsApi } from '../../api/bookings';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate, formatTimeRange } from '../../lib/format';

export default function History() {
  const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ['my', 'history', page], queryFn: () => bookingsApi.history(page) });

  const totalHours = query.data?.items.reduce((sum, item) => sum + item.hours, 0) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your volunteering history"
        description="A record of the sessions you've completed."
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            Print this page
          </Button>
        }
      />

      {query.isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your history." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No completed sessions yet"
          description="Once a booking is completed, it will appear here."
        />
      )}

      {query.data && query.data.items.length > 0 && (
        <>
          <p className="text-sm text-ink-muted print:hidden">
            {query.data.totalItems} completed session{query.data.totalItems === 1 ? '' : 's'} ·{' '}
            {totalHours.toFixed(1)} hours on this page
          </p>
          <div className="space-y-4">
            {query.data.items.map((item) => (
              <Card key={item.bookingId} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="font-semibold text-ink">{item.opportunityTitle}</p>
                  <p className="mt-0.5 text-sm text-ink-muted">{item.organisationName}</p>
                  <p className="mt-1 text-sm text-ink">
                    {formatDate(item.date)} · {formatTimeRange(item.startTime, item.endTime)} · Party of{' '}
                    {item.partySize}
                  </p>
                  {(item.companyName || item.teamName) && (
                    <p className="mt-1 text-xs text-ink-subtle">
                      {[item.companyName, item.teamName].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-ink-subtle">
                    {item.hours} hours this session · {item.totalVolunteerHours} hours total for this
                    opportunity · Reference {item.reference}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end print:hidden">
                  <a
                    href={bookingsApi.confirmationUrl(item.bookingId)}
                    className="text-sm font-medium text-accent hover:underline"
                  >
                    Download confirmation (PDF)
                  </a>
                  {!item.reviewed && (
                    <Link to="/my/reviews" className="text-sm font-medium text-accent hover:underline">
                      Leave a review
                    </Link>
                  )}
                </div>
              </Card>
            ))}
          </div>
          <div className="print:hidden">
            <Pagination
              page={page + 1}
              totalPages={query.data.totalPages}
              onPageChange={(p) => setPage(p - 1)}
            />
          </div>
        </>
      )}
    </div>
  );
}
