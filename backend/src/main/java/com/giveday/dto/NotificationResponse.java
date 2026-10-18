package com.giveday.dto;

import java.time.Instant;
import java.util.UUID;

/** An in-app notification owned by the caller. */
public record NotificationResponse(
        UUID id,
        String type,
        String title,
        String body,
        String linkUrl,
        String entityType,
        UUID entityId,
        Instant readAt,
        Instant createdAt) {
}
