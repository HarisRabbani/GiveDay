package com.giveday.service;

import java.util.UUID;

/**
 * Creates the internal conversation that accompanies a booking or an invitation.
 *
 * <p>Expressed as an interface so that bookings and invitations do not depend on the
 * messaging area directly; the messaging service provides the implementation.
 */
public interface ConversationStarter {

    /** Idempotent: calling it twice for the same booking returns the same conversation. */
    UUID startOrFindBookingConversation(UUID bookingId);

    /**
     * Creates or finds the conversation for an invitation and posts the invitation message
     * into it, so the volunteer has somewhere to reply.
     */
    UUID startOrFindInvitationConversation(UUID invitationId, String firstMessageBody);
}
