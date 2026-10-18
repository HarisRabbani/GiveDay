package com.giveday.dto;

import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * Starts or finds a conversation. Exactly one of {@code opportunityId}, {@code bookingId}
 * or {@code invitationId} identifies what the conversation is about; {@code message} is an
 * optional opening message, used when a volunteer contacts an organisation directly about
 * an opportunity.
 */
public record StartConversationRequest(
        UUID opportunityId,
        UUID bookingId,
        UUID invitationId,
        @Size(max = 4000) String message) {
}
