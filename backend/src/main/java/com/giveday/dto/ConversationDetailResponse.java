package com.giveday.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A single conversation, visible only to its participants. */
public record ConversationDetailResponse(
        UUID id,
        String subject,
        String contextType,
        UUID contextId,
        List<ParticipantSummaryDto> participants,
        Instant createdAt) {
}
