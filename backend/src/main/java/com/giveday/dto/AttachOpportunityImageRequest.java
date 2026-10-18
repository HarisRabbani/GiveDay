package com.giveday.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record AttachOpportunityImageRequest(
        @NotNull UUID mediaId,
        @Size(max = 255) String caption,
        boolean primaryImage) {
}
