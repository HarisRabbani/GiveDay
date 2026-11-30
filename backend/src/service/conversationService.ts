import { exists, findById, insert, query, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type {
  BookingRow,
  ConversationParticipantRow,
  ConversationRow,
  InvitationRow,
  OpportunityRow,
} from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import * as messageService from './messageService.js';

/**
 * Creates and reads internal conversations: the booking and invitation conversations other
 * services start, plus the conversation a volunteer starts directly with an organisation
 * about an opportunity.
 *
 * Every read is scoped to the caller's own participation. There is no lookup path that
 * returns a conversation, its messages or its participants to someone who is not one of
 * them.
 */

const PREVIEW_LENGTH = 140;

async function addParticipant(conversationId: string, userId: string, organisationId: string | null): Promise<void> {
  if (
    await exists('select 1 from conversation_participant where conversation_id = $1 and user_id = $2', [
      conversationId,
      userId,
    ])
  ) {
    return;
  }
  await insert('conversation_participant', { conversationId, userId, organisationId, joinedAt: now() });
}

async function addOrganisationMembers(conversationId: string, organisationId: string): Promise<void> {
  const members = await query<{ userId: string }>(
    `select user_id from organisation_member where organisation_id = $1 and status = 'ACTIVE' order by created_at, id`,
    [organisationId],
  );
  for (const member of members) {
    await addParticipant(conversationId, member.userId, organisationId);
  }
}

/** Idempotent: calling it twice for the same booking returns the same conversation. */
export async function startOrFindBookingConversation(bookingId: string): Promise<string> {
  return transaction(async () => {
    const existing = await queryOne<{ id: string }>('select id from conversation where booking_id = $1 limit 1', [
      bookingId,
    ]);
    if (existing) {
      return existing.id;
    }
    const booking = await findById<BookingRow>('booking', bookingId);
    if (!booking) {
      throw ApiException.notFound('Booking');
    }
    const opportunity = (await findById<OpportunityRow>('opportunity', booking.opportunityId))!;
    const conversation = await insert<ConversationRow>('conversation', {
      organisationId: opportunity.organisationId,
      opportunityId: opportunity.id,
      bookingId: booking.id,
      subject: opportunity.title,
    } as ConversationRow);
    await addParticipant(conversation.id, booking.organiserUserId, null);
    await addOrganisationMembers(conversation.id, opportunity.organisationId);
    return conversation.id;
  });
}

/**
 * Creates or finds the conversation for an invitation and posts the invitation message
 * into it, so the volunteer has somewhere to reply.
 */
export async function startOrFindInvitationConversation(
  invitationId: string,
  firstMessageBody: string | null,
): Promise<string> {
  return transaction(async () => {
    const invitation = await findById<InvitationRow>('invitation', invitationId);
    if (!invitation) {
      throw ApiException.notFound('Invitation');
    }
    if (invitation.conversationId !== null) {
      return invitation.conversationId;
    }
    const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
    const conversation = await insert<ConversationRow>('conversation', {
      organisationId: invitation.organisationId,
      opportunityId: invitation.opportunityId,
      availabilityPostId: invitation.availabilityPostId,
      subject: opportunity.title,
    } as ConversationRow);
    await addParticipant(conversation.id, invitation.recipientUserId, null);
    await addOrganisationMembers(conversation.id, invitation.organisationId);
    invitation.conversationId = conversation.id;
    await update('invitation', invitation);
    await messageService.postSystemMessage(conversation.id, invitation.invitedByUserId, firstMessageBody);
    return conversation.id;
  });
}

/**
 * A volunteer contacting an organisation about an opportunity before booking, only
 * available when the opportunity accepts contact through the platform. Idempotent per
 * volunteer and opportunity.
 */
export async function startOpportunityConversation(
  userId: string,
  opportunityId: string,
  firstMessageBody: string | null,
): Promise<string> {
  return transaction(async () => {
    const existing = await queryOne<{ id: string }>(
      `select c.id from conversation c where c.opportunity_id = $1 and c.booking_id is null
          and exists (select 1 from conversation_participant p where p.conversation_id = c.id and p.user_id = $2)
        order by c.created_at limit 1`,
      [opportunityId, userId],
    );
    if (existing) {
      return existing.id;
    }
    const opportunity = await findById<OpportunityRow>('opportunity', opportunityId);
    if (!opportunity) {
      throw ApiException.notFound('Opportunity');
    }
    if (!opportunity.contactViaPlatform) {
      throw ApiException.conflict(
        'conversation.contact_disabled',
        'This organisation does not accept messages before booking',
      );
    }
    if (!(await findById('app_user', userId))) {
      throw ApiException.notFound('Account');
    }
    const conversation = await insert<ConversationRow>('conversation', {
      organisationId: opportunity.organisationId,
      opportunityId: opportunity.id,
      subject: opportunity.title,
    } as ConversationRow);
    await addParticipant(conversation.id, userId, null);
    await addOrganisationMembers(conversation.id, opportunity.organisationId);
    await messageService.postSystemMessage(conversation.id, userId, firstMessageBody);
    return conversation.id;
  });
}

type ParticipantWithNames = ConversationParticipantRow & { displayName: string; organisationName: string | null };

async function participantsOf(conversationIds: string[]): Promise<ParticipantWithNames[]> {
  if (conversationIds.length === 0) {
    return [];
  }
  return query<ParticipantWithNames>(
    `select p.*, u.display_name, o.name as organisation_name from conversation_participant p
       join app_user u on u.id = p.user_id left join organisation o on o.id = p.organisation_id
      where p.conversation_id = any($1::uuid[]) order by p.joined_at, p.id`,
    [conversationIds],
  );
}

function toParticipantSummary(participant: ParticipantWithNames) {
  return {
    id: participant.userId,
    displayName: participant.displayName,
    organisationName: participant.organisationName,
  };
}

function preview(body: string): string {
  const singleLine = body.replace(/\n/g, ' ').replace(/\t/g, ' ');
  return singleLine.length <= PREVIEW_LENGTH ? singleLine : singleLine.slice(0, PREVIEW_LENGTH) + '…';
}

function contextType(conversation: ConversationRow): string {
  if (conversation.bookingId !== null) return 'BOOKING';
  if (conversation.availabilityPostId !== null) return 'INVITATION';
  if (conversation.opportunityId !== null) return 'OPPORTUNITY';
  return 'ORGANISATION';
}

function contextId(conversation: ConversationRow): string | null {
  return conversation.bookingId ?? conversation.availabilityPostId ?? conversation.opportunityId ?? conversation.organisationId;
}

export async function list(userId: string, paging: Paging) {
  const page = await pagedQuery<ConversationRow>(
    `select c.* from conversation c join conversation_participant p on p.conversation_id = c.id where p.user_id = $1`,
    [userId],
    'coalesce(c.last_message_at, c.created_at) desc, c.id desc',
    paging,
  );
  const ids = page.items.map((conversation) => conversation.id);
  const participants = await participantsOf(ids);
  const latest = new Map<string, string>();
  if (ids.length > 0) {
    const messages = await query<{ conversationId: string; body: string }>(
      `select distinct on (conversation_id) conversation_id, body from message
        where conversation_id = any($1::uuid[]) and deleted_at is null
        order by conversation_id, created_at desc, id desc`,
      [ids],
    );
    for (const message of messages) {
      latest.set(message.conversationId, message.body);
    }
  }
  return mapPage(page, async (conversation) => {
    const others = participants
      .filter((participant) => participant.conversationId === conversation.id && participant.userId !== userId)
      .map(toParticipantSummary);
    const lastBody = latest.get(conversation.id);
    return {
      id: conversation.id,
      subject: conversation.subject,
      contextType: contextType(conversation),
      contextId: contextId(conversation),
      otherParticipants: others,
      lastMessagePreview: lastBody === undefined ? null : preview(lastBody),
      lastMessageAt: conversation.lastMessageAt,
      unreadCount: await messageService.unreadCount(userId, conversation.id),
    };
  });
}

export async function get(userId: string, conversationId: string) {
  const conversation = await findById<ConversationRow>('conversation', conversationId);
  if (!conversation) {
    throw ApiException.notFound('Conversation');
  }
  await messageService.requireParticipant(conversationId, userId);
  const participants = await participantsOf([conversationId]);
  return {
    id: conversation.id,
    subject: conversation.subject,
    contextType: contextType(conversation),
    contextId: contextId(conversation),
    participants: participants.map(toParticipantSummary),
    createdAt: conversation.createdAt,
  };
}
