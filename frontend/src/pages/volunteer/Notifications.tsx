import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { notificationsApi } from '../../api/notifications';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { cn } from '../../lib/utils';

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['notifications', 'list', { unreadOnly, page }],
    queryFn: () => notificationsApi.list({ unreadOnly, page }),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: invalidate,
  });
  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: invalidate,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Updates about your bookings, invitations, messages and saved searches."
        actions={
          <Button
            variant="secondary"
            onClick={() => markAllReadMutation.mutate()}
            loading={markAllReadMutation.isPending}
          >
            Mark all as read
          </Button>
        }
      />

      <Switch
        checked={unreadOnly}
        onChange={(checked) => {
          setUnreadOnly(checked);
          setPage(0);
        }}
        label="Show unread only"
      />

      {query.isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      )}

      {query.isError && (
        <ErrorState description="We couldn't load your notifications." onRetry={() => query.refetch()} />
      )}

      {query.data && query.data.items.length === 0 && <EmptyState title="No notifications" />}

      {query.data && query.data.items.length > 0 && (
        <div className="space-y-2">
          {query.data.items.map((notification) => {
            const unread = !notification.readAt;
            const content = (
              <div
                className={cn(
                  'flex items-start justify-between gap-3 rounded-lg border p-4',
                  unread ? 'border-accent-light bg-accent-light/40' : 'border-border bg-white',
                )}
              >
                <div>
                  <div className="flex items-center gap-2">
                    {unread && <Badge tone="accent">New</Badge>}
                    <p className="font-medium text-ink">{notification.title}</p>
                  </div>
                  {notification.body && <p className="mt-1 text-sm text-ink-muted">{notification.body}</p>}
                  <p className="mt-1 text-xs text-ink-subtle">{formatWhen(notification.createdAt)}</p>
                </div>
                {unread && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(event) => {
                      event.preventDefault();
                      markReadMutation.mutate(notification.id);
                    }}
                  >
                    Mark as read
                  </Button>
                )}
              </div>
            );
            return notification.linkUrl ? (
              <Link
                key={notification.id}
                to={notification.linkUrl}
                data-testid="notification-row"
                className="block"
              >
                {content}
              </Link>
            ) : (
              <div key={notification.id} data-testid="notification-row">
                {content}
              </div>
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
