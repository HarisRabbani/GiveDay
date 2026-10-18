import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/errors';
import { profileApi, type NotificationPreferences } from '../../api/profile';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { PageHeader } from '../../components/layout/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';

const CATEGORIES: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  {
    key: 'emailEnabled',
    label: 'Email notifications',
    description: 'The master switch for every email below.',
  },
  {
    key: 'emailBookings',
    label: 'Bookings',
    description: 'Requests accepted, declined, cancelled or completed.',
  },
  { key: 'emailMessages', label: 'Messages', description: 'New messages from organisations.' },
  {
    key: 'emailInvitations',
    label: 'Invitations',
    description: 'When an organisation invites you to an opportunity.',
  },
  {
    key: 'emailSavedSearches',
    label: 'Saved search alerts',
    description: 'New matches for searches you have alerts on.',
  },
  { key: 'emailReminders', label: 'Reminders', description: 'Reminders ahead of an upcoming booking.' },
  {
    key: 'emailModeration',
    label: 'Moderation updates',
    description: 'Decisions on your availability posts.',
  },
  { key: 'emailReviews', label: 'Reviews', description: 'Requests to review a completed booking.' },
];

export default function AccountNotifications() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const query = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: profileApi.notificationPreferences,
  });
  const [local, setLocal] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    if (query.data) setLocal(query.data);
  }, [query.data]);

  const mutation = useMutation({
    mutationFn: (next: NotificationPreferences) => profileApi.updateNotificationPreferences(next),
    onMutate: () => ({ previous: local }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['notification-preferences'], saved);
      setLocal(saved);
    },
    onError: (error, _next, context) => {
      if (context?.previous) setLocal(context.previous);
      showToast({
        title: 'Could not save',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      });
    },
  });

  function toggle(key: keyof NotificationPreferences) {
    if (!local) return;
    const next = { ...local, [key]: !local[key] };
    setLocal(next);
    mutation.mutate(next);
  }

  if (query.isLoading || !local) {
    return (
      <div className="space-y-6">
        <PageHeader title="Notification settings" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Notification settings" />
        <ErrorState
          description="We couldn't load your notification settings."
          onRetry={() => query.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification settings"
        description="Choose which emails GiveDay sends you. In-app notifications are always on."
      />
      <Card className="divide-y divide-border">
        {CATEGORIES.map((category) => (
          <div
            key={category.key}
            className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
          >
            <div>
              <p className="font-medium text-ink">{category.label}</p>
              <p className="text-sm text-ink-muted">{category.description}</p>
            </div>
            <Switch
              checked={local[category.key]}
              onChange={() => toggle(category.key)}
              label={category.label}
              hideLabel
              disabled={category.key !== 'emailEnabled' && !local.emailEnabled}
            />
          </div>
        ))}
      </Card>
    </div>
  );
}
