package com.giveday.dto;

import com.giveday.domain.CostType;
import com.giveday.domain.ModerationStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Everything an administrator needs to decide on an opportunity, in one response. */
public record AdminOpportunityResponse(
        UUID id,
        String title,
        String summary,
        AdminOrganisationRefResponse organisation,
        String venueName,
        String city,
        String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        boolean remote,
        CostType costType,
        BigDecimal costAmount,
        String costDescription,
        int minGroupSize,
        int maxGroupSize,
        List<String> activityTypes,
        List<String> causeTypes,
        long slotCount,
        ModerationStatus moderationStatus,
        String moderationReason,
        Instant submittedAt,
        Instant publishedAt,
        Instant archivedAt,
        Instant createdAt) {
}
