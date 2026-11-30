import { exists, findById, insert, query, queryOne, scalar, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { AppUserRow, ConversationParticipantRow, ConversationRow, MessageRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import { rateLimiter } from '../security/rateLimiter.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';

/**
 * Posting and reading messages within a conversation.
 *
 * Every message is stored and returned as plain text: the body is never parsed or rendered
 * as HTML, and control characters other than newline and tab are rejected on the way in so
 * nothing unexpected ends up in the database.
 */

const MAX_BODY_LENGTH = 4000;
/** Everything in C0 except tab (0x09) and line feed (0x0A), plus DEL. */
const DISALLOWED_CONTROL_CHARS = /[\x00-\x08\x0B-\x1F\x7F]/;

type MessageWithSender = MessageRow & { senderDisplayName: string };

function toResponse(message: MessageWithSender, viewerId: string) {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderUserId,
    senderDisplayName: message.senderDisplayName,
    body: message.body,
    createdAt: message.createdAt,
    mine: message.senderUserId === viewerId,
  };
}

async function requireConversation(conversationId: string): Promise<ConversationRow> {
  const conversation = await findById<ConversationRow>('conversation', conversationId);
  if (!conversation) {
    throw ApiException.notFound('Conversation');
  }
  return conversation;
}

/** The caller's participant row, or 403 when they are not part of the conversation. */
export async function requireParticipant(conversationId: string, userId: string): Promise<ConversationParticipantRow> {
  const participant = await queryOne<ConversationParticipantRow>(
    'select * from conversation_participant where conversation_id = $1 and user_id = $2',
    [conversationId, userId],
  );
  if (!participant) {
    throw ApiException.forbidden('You are not part of this conversation');
  }
  return participant;
}

function validateBody(body: string | null): string {
  if (body === null || body.trim() === '') {
    throw ApiException.badRequest('message.empty', 'Message cannot be empty');
  }
  if (body.length > MAX_BODY_LENGTH) {
    throw ApiException.badRequest('message.too_long', `Messages are limited to ${MAX_BODY_LENGTH} characters`);
  }
  if (DISALLOWED_CONTROL_CHARS.test(body)) {
    throw ApiException.badRequest('message.invalid_characters', 'Messages cannot contain control characters');
  }
  return body;
}

async function otherParticipants(conversationId: string, userId: string): Promise<ConversationParticipantRow[]> {
  return query<ConversationParticipantRow>(
    'select * from conversation_participant where conversation_id = $1 and user_id <> $2 order by joined_at, id',
    [conversationId, userId],
  );
}

/** True when either party has blocked the other. */
export async function isBlocked(a: string, b: string): Promise<boolean> {
  return exists(
    `select 1 from user_block where (blocker_user_id = $1 and blocked_user_id = $2)
        or (blocker_user_id = $2 and blocked_user_id = $1)`,
    [a, b],
  );
}

async function post(
  conversation: ConversationRow,
  sender: AppUserRow,
  body: string,
  others: ConversationParticipantRow[],
): Promise<MessageWithSender> {
  const message = await insert<MessageRow>('message', {
    conversationId: conversation.id,
    senderUserId: sender.id,
    body,
  } as MessageRow);
  conversation.lastMessageAt = message.createdAt;
  await update('conversation', conversation);
  for (const other of others) {
    await dispatch({
      recipientUserId: other.userId,
      type: 'MESSAGE_RECEIVED',
      title: 'New message',
      body: `${sender.displayName} sent you a message`,
      linkPath: `/messages/${conversation.id}`,
      entityType: 'CONVERSATION',
      entityId: conversation.id,
    });
  }
  return { ...message, senderDisplayName: sender.displayName };
}

/** Posts a message from a caller who must already be a participant. */
export async function send(userId: string, conversationId: string, body: string | null) {
  return transaction(async () => {
    const conversation = await requireConversation(conversationId);
    await requireParticipant(conversationId, userId);
    const validated = validateBody(body);
    const others = await otherParticipants(conversationId, userId);
    for (const other of others) {
      if (await isBlocked(userId, other.userId)) {
        throw new ApiException(403, 'message.blocked', 'You cannot message this person');
      }
    }
    rateLimiter.checkMessage(userId);
    const sender = await findById<AppUserRow>('app_user', userId);
    const message = await post(conversation, sender!, validated, others);
    return toResponse(message, userId);
  });
}

/**
 * Posts the opening message of a system-initiated conversation (an invitation, or a
 * volunteer's first message to an organisation). Not subject to the per-user rate limit
 * or block check: the workflow that calls it has already authorised the sender.
 */
export async function postSystemMessage(conversationId: string, senderId: string, body: string | null): Promise<void> {
  if (body === null || body.trim() === '') {
    return;
  }
  await transaction(async () => {
    const conversation = await requireConversation(conversationId);
    const sender = await findById<AppUserRow>('app_user', senderId);
    if (!sender) {
      throw ApiException.notFound('Account');
    }
    const validated = validateBody(body);
    await post(conversation, sender, validated, await otherParticipants(conversationId, senderId));
  });
}

export async function list(userId: string, conversationId: string, paging: Paging) {
  await requireParticipant(conversationId, userId);
  const page = await pagedQuery<MessageWithSender>(
    `select m.*, u.display_name as sender_display_name from message m join app_user u on u.id = m.sender_user_id
      where m.conversation_id = $1 and m.deleted_at is null`,
    [conversationId],
    'm.created_at desc, m.id desc',
    paging,
  );
  return mapPage(page, (message) => toResponse(message, userId));
}

/**
 * Retracts a message the caller sent. Soft, not destructive: the row stays so the
 * conversation's history and any report that refers to it remain intact, but the content
 * stops being served to anyone, including the sender. Only the sender may retract.
 */
export async function deleteMessage(userId: string, conversationId: string, messageId: string): Promise<void> {
  await transaction(async () => {
    await requireParticipant(conversationId, userId);
    const message = await findById<MessageRow>('message', messageId);
    // Checked rather than assumed: a message id from another conversation must not be
    // reachable just because the caller belongs to this one.
    if (!message || message.conversationId !== conversationId) {
      throw ApiException.notFound('Message');
    }
    if (message.senderUserId !== userId) {
      throw ApiException.forbidden('You can only retract your own messages');
    }
    if (message.deletedAt !== null) {
      return;
    }
    await query('update message set deleted_at = $2 where id = $1', [message.id, now()]);
  });
}

export async function markRead(userId: string, conversationId: string): Promise<void> {
  await transaction(async () => {
    const participant = await requireParticipant(conversationId, userId);
    await query('update conversation_participant set last_read_at = $2 where id = $1', [participant.id, now()]);
  });
}

/** Unread messages in one conversation: newer than the participant last read, not their own. */
export async function unreadCount(userId: string, conversationId: string): Promise<number> {
  const participant = await requireParticipant(conversationId, userId);
  return scalar(
    `select count(*) from message where conversation_id = $1 and sender_user_id <> $2 and deleted_at is null
        and created_at > $3`,
    [conversationId, userId, participant.lastReadAt ?? new Date(0)],
  );
}

/** The number of conversations with at least one unread message, for the header badge. */
export async function totalUnreadConversations(userId: string): Promise<number> {
  return scalar(
    `select count(distinct p.conversation_id) from conversation_participant p
      where p.user_id = $1 and exists (
        select 1 from message m where m.conversation_id = p.conversation_id
           and m.sender_user_id <> $1 and m.deleted_at is null
           and (p.last_read_at is null or m.created_at > p.last_read_at))`,
    [userId],
  );
}
