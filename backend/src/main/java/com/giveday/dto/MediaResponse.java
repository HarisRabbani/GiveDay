package com.giveday.dto;

import com.giveday.domain.MediaModerationStatus;

import java.time.Instant;
import java.util.UUID;

/** Metadata about a stored image. The bytes are served from a separate endpoint. */
public record MediaResponse(
        UUID id,
        String contentType,
        long sizeBytes,
        Integer width,
        Integer height,
        MediaModerationStatus moderationStatus,
        String url,
        String thumbnailUrl,
        Instant createdAt) {
}
