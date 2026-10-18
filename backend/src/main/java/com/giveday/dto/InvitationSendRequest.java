package com.giveday.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * An organisation inviting the creator of an availability post to one of its own
 * opportunities.
 */
public record InvitationSendRequest(
        @NotNull UUID organisationId,
        @NotNull UUID opportunityId,
        @NotNull UUID availabilityPostId,
        UUID slotId,
        @Size(max = 2000) String message) {
}
