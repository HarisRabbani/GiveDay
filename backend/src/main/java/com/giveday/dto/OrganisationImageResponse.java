package com.giveday.dto;

import com.giveday.domain.MediaModerationStatus;

import java.time.Instant;
import java.util.UUID;

public record OrganisationImageResponse(
        UUID id,
        UUID mediaId,
        String caption,
        int sortOrder,
        MediaModerationStatus moderationStatus,
        Instant createdAt) {
}
