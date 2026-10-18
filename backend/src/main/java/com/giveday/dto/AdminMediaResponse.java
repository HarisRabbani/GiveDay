package com.giveday.dto;

import com.giveday.domain.MediaModerationStatus;

import java.time.Instant;
import java.util.UUID;

public record AdminMediaResponse(
        UUID id,
        String thumbnailUrl,
        String uploaderDisplayName,
        String originalFilename,
        String contentType,
        Integer width,
        Integer height,
        long sizeBytes,
        MediaModerationStatus moderationStatus,
        String moderationReason,
        Instant createdAt) {
}
