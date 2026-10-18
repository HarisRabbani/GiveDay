import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { conversationsApi } from '../../api/conversations';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';

function formatWhen(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function Messages() {
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: ['conversations', 'list', page],
    queryFn: () => conversationsApi.list(page),
    refetchInterval: 15_000,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Conversations with organisations about your bookings and invitations."
      />

      {query.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your messages." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && (
        <EmptyState
          title="No conversations yet"
          description="Messages about your bookings and invitations will appear here."
        />
      )}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-3">
          {query.data.items.map((conversation) => {
            const names = conversation.otherParticipants
              .map((p) => p.organisationName ?? p.displayName)
              .join(', ');
            return (
              <Link
                key={conversation.id}
                to={`/messages/${conversation.id}`}
                className="block rounded-lg border border-border bg-white p-4 hover:border-accent"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{conversation.subject ?? names}</p>
                    <p className="mt-0.5 text-sm text-ink-muted">{names}</p>
                    {conversation.lastMessagePreview && (
                      <p className="mt-1 line-clamp-1 text-sm text-ink-subtle">
                        {conversation.lastMessagePreview}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-xs text-ink-subtle">{formatWhen(conversation.lastMessageAt)}</span>
                    {conversation.unreadCount > 0 && (
                      <Badge tone="accent">{conversation.unreadCount} new</Badge>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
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
