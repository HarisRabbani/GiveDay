import { config } from '../config.js';
import { exists, findById, insert, query, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { InvitationStatus } from '../domain/enums.js';
import type {
  AppUserRow,
  AvailabilityPostRow,
  InvitationRow,
  OpportunityRow,
  OpportunitySlotRow,
  OrganisationRow,
} from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { InvitationSendBody } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import { activeMemberIds, toOpportunitySummary } from '../mapper/bookingMapper.js';
import { toOrganisationSummaryDto } from '../mapper/organisationMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { ApiException } from '../support/apiException.js';
import { now, today } from '../support/clock.js';
import { isBefore } from '../support/time.js';
import * as bookingService from './bookingService.js';
import { startOrFindInvitationConversation } from './conversationService.js';
import * as access from './organisationAccess.js';

/**
 * Invitations: an organisation reaching out to a volunteer who published availability.
 *
 * This is the closing step of the reverse marketplace. An invitation always creates an
 * internal conversation, so the volunteer has somewhere to reply without either side
 * exchanging contact details, and accepting one can turn straight into a booking request.
 */

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

async function requireInvitation(invitationId: string): Promise<InvitationRow> {
  const invitation = await findById<InvitationRow>('invitation', invitationId);
  if (!invitation) {
    throw ApiException.notFound('Invitation');
  }
  return invitation;
}

async function displayName(userId: string): Promise<string> {
  return (await queryOne<{ displayName: string }>('select display_name from app_user where id = $1', [userId]))!
    .displayName;
}

async function toResponse(invitation: InvitationRow) {
  const organisation = (await findById<OrganisationRow>('organisation', invitation.organisationId))!;
  const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
  return {
    id: invitation.id,
    organisation: toOrganisationSummaryDto(organisation),
    opportunity: await toOpportunitySummary(opportunity),
    slotId: invitation.slotId,
    availabilityPostId: invitation.availabilityPostId,
    invitedBy: { id: invitation.invitedByUserId, displayName: await displayName(invitation.invitedByUserId) },
    recipient: { id: invitation.recipientUserId, displayName: await displayName(invitation.recipientUserId) },
    message: invitation.message,
    status: invitation.status,
    conversationId: invitation.conversationId,
    bookingId: invitation.bookingId,
    expiresAt: invitation.expiresAt,
    respondedAt: invitation.respondedAt,
    createdAt: invitation.createdAt,
  };
}

export async function send(userId: string, request: InvitationSendBody) {
  return transaction(async () => {
    // Only a verified organisation may approach volunteers.
    await access.requireMember(userId, request.organisationId!);
    await access.requireVerified(request.organisationId!);
    const organisation = await findById<OrganisationRow>('organisation', request.organisationId!);
    if (!organisation) {
      throw ApiException.notFound('Organisation');
    }
    const opportunity = await findById<OpportunityRow>('opportunity', request.opportunityId!);
    if (!opportunity) {
      throw ApiException.notFound('Opportunity');
    }
    if (opportunity.organisationId !== organisation.id) {
      throw ApiException.forbidden('That opportunity does not belong to your organisation');
    }
    if (opportunity.moderationStatus !== 'APPROVED') {
      throw ApiException.conflict(
        'invitation.opportunity_not_approved',
        'You can only invite volunteers to an approved opportunity',
      );
    }
    const post = await findById<AvailabilityPostRow>('availability_post', request.availabilityPostId!);
    if (!post) {
      throw ApiException.notFound('Availability post');
    }
    if (post.status !== 'APPROVED') {
      throw ApiException.conflict('invitation.post_not_available', 'That availability post is not open to invitations');
    }
    if (isBefore(post.expiresAt, today())) {
      throw ApiException.conflict('invitation.post_expired', 'That availability post has expired');
    }
    // Inviting your own colleague through the marketplace makes no sense.
    if (
      await exists('select 1 from organisation_member where organisation_id = $1 and user_id = $2', [
        organisation.id,
        post.creatorUserId,
      ])
    ) {
      throw ApiException.conflict('invitation.own_member', 'That volunteer is already part of your organisation');
    }
    if (
      await exists(
        `select 1 from invitation where organisation_id = $1 and opportunity_id = $2 and availability_post_id = $3
            and status = 'PENDING'`,
        [organisation.id, opportunity.id, post.id],
      )
    ) {
      throw ApiException.conflict(
        'invitation.duplicate',
        'You already have a pending invitation to this volunteer for this opportunity',
      );
    }
    let slot: OpportunitySlotRow | undefined;
    if (request.slotId !== null) {
      slot = await findById<OpportunitySlotRow>('opportunity_slot', request.slotId);
      if (!slot) {
        throw ApiException.notFound('Date');
      }
      if (slot.opportunityId !== opportunity.id) {
        throw ApiException.badRequest('invitation.slot_mismatch', 'That date does not belong to this opportunity');
      }
    }
    if (
      !(await exists('select 1 from organisation_member where organisation_id = $1 and user_id = $2', [
        organisation.id,
        userId,
      ]))
    ) {
      throw ApiException.forbidden('You are not a member of this organisation');
    }
    const invitation = await insert<InvitationRow>('invitation', {
      organisationId: organisation.id,
      opportunityId: opportunity.id,
      slotId: slot?.id ?? null,
      availabilityPostId: post.id,
      invitedByUserId: userId,
      recipientUserId: post.creatorUserId,
      message: blankToNull(request.message),
      status: 'PENDING',
      expiresAt: new Date(now().getTime() + config().invitations.defaultTtlDays * 86_400_000),
    } as InvitationRow);
    // The volunteer needs somewhere to reply without either side sharing contact details.
    const opening = invitation.message ?? `We would like to invite you to ${opportunity.title}.`;
    await startOrFindInvitationConversation(invitation.id, opening);
    await dispatch({
      recipientUserId: post.creatorUserId,
      type: 'INVITATION_RECEIVED',
      title: 'You have been invited to volunteer',
      body: `${organisation.name} invited you to ${opportunity.title}`,
      linkPath: '/my/invitations',
      entityType: 'INVITATION',
      entityId: invitation.id,
    });
    return toResponse((await findById<InvitationRow>('invitation', invitation.id))!);
  });
}

export async function accept(userId: string, invitationId: string) {
  return transaction(async () => {
    let invitation = await requireRecipient(invitationId, userId);
    requirePending(invitation);
    invitation.status = 'ACCEPTED';
    invitation.respondedAt = now();
    // When the invitation named a date, accepting it turns into a real booking request that
    // the organisation still has to confirm, keeping capacity handling in one place.
    if (invitation.slotId !== null) {
      const post = (await findById<AvailabilityPostRow>('availability_post', invitation.availabilityPostId))!;
      const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
      let partySize = Math.max(1, post.volunteerCount);
      partySize = Math.min(partySize, opportunity.maxGroupSize);
      partySize = Math.max(partySize, opportunity.minGroupSize);
      const booking = await bookingService.request(userId, {
        opportunityId: opportunity.id,
        slotId: invitation.slotId,
        partySize,
        companyName: post.companyName,
        teamName: post.teamName,
        volunteerMessage: 'Accepted your invitation.',
      });
      invitation.bookingId = booking.id;
    }
    invitation = await update('invitation', invitation);
    const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
    await notifyOrganisation(
      invitation,
      'INVITATION_ACCEPTED',
      'An invitation was accepted',
      `${await displayName(invitation.recipientUserId)} accepted your invitation to ${opportunity.title}`,
    );
    return toResponse(invitation);
  });
}

export async function decline(userId: string, invitationId: string) {
  return transaction(async () => {
    let invitation = await requireRecipient(invitationId, userId);
    requirePending(invitation);
    invitation.status = 'DECLINED';
    invitation.respondedAt = now();
    invitation = await update('invitation', invitation);
    const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
    await notifyOrganisation(
      invitation,
      'INVITATION_DECLINED',
      'An invitation was declined',
      `${await displayName(invitation.recipientUserId)} declined your invitation to ${opportunity.title}`,
    );
    return toResponse(invitation);
  });
}

export async function withdraw(userId: string, invitationId: string) {
  return transaction(async () => {
    let invitation = await requireInvitation(invitationId);
    await access.requireMember(userId, invitation.organisationId);
    requirePending(invitation);
    invitation.status = 'WITHDRAWN';
    invitation.respondedAt = now();
    invitation = await update('invitation', invitation);
    return toResponse(invitation);
  });
}

export async function get(userId: string, invitationId: string) {
  const invitation = await requireInvitation(invitationId);
  if (invitation.recipientUserId !== userId) {
    await access.requireMember(userId, invitation.organisationId);
  }
  return toResponse(invitation);
}

export async function listForRecipient(userId: string, status: InvitationStatus | null, paging: Paging) {
  const page = await pagedQuery<InvitationRow>(
    `select * from invitation where recipient_user_id = $1 and ($2::text is null or status = $2::text)`,
    [userId, status],
    'created_at desc, id desc',
    paging,
  );
  return mapPage(page, toResponse);
}

export async function listForOrganisation(
  userId: string,
  organisationId: string,
  status: InvitationStatus | null,
  paging: Paging,
) {
  await access.requireMember(userId, organisationId);
  const page = await pagedQuery<InvitationRow>(
    `select * from invitation where organisation_id = $1 and ($2::text is null or status = $2::text)`,
    [organisationId, status],
    'created_at desc, id desc',
    paging,
  );
  return mapPage(page, toResponse);
}

/** Expires invitations nobody answered, so they stop appearing as live. */
export async function expireOverdueInvitations(): Promise<void> {
  await transaction(async () => {
    const overdue = await query<InvitationRow>(
      `select * from invitation where status = 'PENDING' and expires_at < $1 order by created_at, id`,
      [now()],
    );
    for (const invitation of overdue) {
      invitation.status = 'EXPIRED';
      await update('invitation', invitation);
      const organisation = (await findById<OrganisationRow>('organisation', invitation.organisationId))!;
      const opportunity = (await findById<OpportunityRow>('opportunity', invitation.opportunityId))!;
      const recipient = (await findById<AppUserRow>('app_user', invitation.recipientUserId))!;
      // Both sides are left waiting on an answer that will now never come, so both are told.
      await dispatch({
        recipientUserId: invitation.recipientUserId,
        type: 'INVITATION_EXPIRED',
        title: 'An invitation has expired',
        body: `The invitation from ${organisation.name} to ${opportunity.title} has expired.`,
        linkPath: '/my/invitations',
        entityType: 'INVITATION',
        entityId: invitation.id,
      });
      await notifyOrganisation(
        invitation,
        'INVITATION_EXPIRED',
        'An invitation expired',
        `Your invitation to ${recipient.displayName} for ${opportunity.title} expired without an answer.`,
      );
    }
  });
}

async function requireRecipient(invitationId: string, userId: string): Promise<InvitationRow> {
  const invitation = await requireInvitation(invitationId);
  if (invitation.recipientUserId !== userId) {
    throw ApiException.forbidden('This invitation is not addressed to you');
  }
  return invitation;
}

function requirePending(invitation: InvitationRow): void {
  if (invitation.status !== 'PENDING') {
    throw ApiException.conflict('invitation.not_pending', 'This invitation has already been answered');
  }
  if (invitation.expiresAt.getTime() < now().getTime()) {
    throw ApiException.conflict('invitation.expired', 'This invitation has expired');
  }
}

async function notifyOrganisation(
  invitation: InvitationRow,
  type: NotificationType,
  title: string,
  body: string,
): Promise<void> {
  for (const memberId of await activeMemberIds(invitation.organisationId)) {
    await dispatch({
      recipientUserId: memberId,
      type,
      title,
      body,
      linkPath: `/org/${invitation.organisationId}/invitations`,
      entityType: 'INVITATION',
      entityId: invitation.id,
    });
  }
}
