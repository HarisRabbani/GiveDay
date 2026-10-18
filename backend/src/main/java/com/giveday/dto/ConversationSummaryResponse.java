package com.giveday.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** One row of the caller's conversation list. */
public record ConversationSummaryResponse(
        UUID id,
        String subject,
        String contextType,
        UUID contextId,
        List<ParticipantSummaryDto> otherParticipants,
        String lastMessagePreview,
        Instant lastMessageAt,
        long unreadCount) {
}
