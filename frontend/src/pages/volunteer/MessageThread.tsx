import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { conversationsApi } from '../../api/conversations';
import { isApiError } from '../../api/errors';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/utils';

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MessageThread() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [body, setBody] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const conversationQuery = useQuery({
    queryKey: ['conversations', id],
    queryFn: () => conversationsApi.get(id!),
    enabled: Boolean(id),
  });

  const messagesQuery = useQuery({
    queryKey: ['conversations', id, 'messages'],
    queryFn: () => conversationsApi.messages(id!, 0, 100),
    enabled: Boolean(id),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (id)
      conversationsApi
        .markRead(id)
        .then(() => queryClient.invalidateQueries({ queryKey: ['conversations'] }));
  }, [id, queryClient]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messagesQuery.data]);

  const sendMutation = useMutation({
    mutationFn: (text: string) => conversationsApi.sendMessage(id!, text),
    onSuccess: () => {
      setBody('');
      queryClient.invalidateQueries({ queryKey: ['conversations', id, 'messages'] });
      queryClient.invalidateQueries({ queryKey: ['conversations', 'list'] });
    },
    onError: (error) =>
      showToast({
        title: 'Message not sent',
        description: isApiError(error) ? (error.detail ?? error.message) : undefined,
        variant: 'error',
      }),
  });

  if (conversationQuery.isLoading || messagesQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Conversation" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (conversationQuery.isError || messagesQuery.isError || !conversationQuery.data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Conversation" />
        <ErrorState
          description="We couldn't load this conversation."
          onRetry={() => conversationQuery.refetch()}
        />
      </div>
    );
  }

  const conversation = conversationQuery.data;
  const names = conversation.participants
    .map((p) => p.organisationName ?? p.displayName)
    .filter(Boolean)
    .join(', ');

  function submitMessage() {
    const trimmed = body.trim();
    if (!trimmed) return;
    sendMutation.mutate(trimmed);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitMessage();
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col space-y-4">
      <div>
        <Link to="/messages" className="text-sm font-medium text-accent hover:underline">
          &larr; Back to messages
        </Link>
        <PageHeader title={conversation.subject ?? 'Conversation'} description={names} />
      </div>

      <div
        className="flex-1 space-y-3 overflow-y-auto rounded-lg border border-border bg-white p-4"
        aria-live="polite"
      >
        {messagesQuery.data?.items.length === 0 && (
          <p className="text-sm text-ink-muted">No messages yet — say hello.</p>
        )}
        {messagesQuery.data?.items.map((message) => (
          <div key={message.id} className={cn('flex flex-col', message.mine ? 'items-end' : 'items-start')}>
            <div
              className={cn(
                'max-w-md rounded-lg px-3 py-2 text-sm',
                message.mine ? 'bg-accent text-white' : 'bg-surface text-ink',
              )}
            >
              {!message.mine && (
                <p className="mb-0.5 text-xs font-medium opacity-80">{message.senderDisplayName}</p>
              )}
              <p className="whitespace-pre-wrap">{message.body}</p>
            </div>
            <span className="mt-1 text-xs text-ink-subtle">{formatWhen(message.createdAt)}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor="message-body" className="sr-only">
          Write a message
        </label>
        <Textarea
          id="message-body"
          rows={2}
          value={body}
          maxLength={4000}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submitMessage();
            }
          }}
          placeholder="Write a plain-text message…"
          className="flex-1"
        />
        <Button type="submit" loading={sendMutation.isPending} disabled={!body.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
