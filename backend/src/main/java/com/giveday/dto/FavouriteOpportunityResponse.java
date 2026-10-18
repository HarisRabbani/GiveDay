package com.giveday.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** One favourited opportunity, with enough detail to render a card. */
public record FavouriteOpportunityResponse(
        UUID opportunityId,
        String title,
        String summary,
        OrganisationSummaryDto organisation,
        UUID primaryImageMediaId,
        String city,
        String postcode,
        boolean remote,
        BigDecimal ratingAverage,
        int ratingCount,
        Instant favouritedAt) {
}
