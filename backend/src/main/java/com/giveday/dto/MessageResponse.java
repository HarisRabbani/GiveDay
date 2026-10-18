package com.giveday.dto;

import java.time.Instant;
import java.util.UUID;

/** A single message. {@code body} is stored and returned as plain text, never as HTML. */
public record MessageResponse(
        UUID id,
        UUID conversationId,
        UUID senderId,
        String senderDisplayName,
        String body,
        Instant createdAt,
        boolean mine) {
}
