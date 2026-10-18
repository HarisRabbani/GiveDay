package com.giveday.dto;

import com.giveday.domain.MediaModerationStatus;

import java.util.UUID;

public record OpportunityImageResponse(
        UUID id,
        UUID mediaId,
        String caption,
        int sortOrder,
        boolean primaryImage,
        MediaModerationStatus moderationStatus) {
}
