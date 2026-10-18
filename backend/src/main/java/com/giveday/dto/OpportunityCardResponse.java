package com.giveday.dto;

import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * A search result card.
 *
 * <p>Carries everything the card shows so the results grid never has to issue a second
 * request per result: where it is, when the next date is, whether there is room for the
 * requested group, what it costs, and how demanding it is.
 */
public record OpportunityCardResponse(
        UUID id,
        String title,
        String summary,
        OrganisationSummaryDto organisation,
        UUID primaryImageMediaId,
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        String city,
        String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        boolean remote,
        Double distanceKm,
        OpportunitySlotResponse nextSlot,
        int availableSlotCount,
        int minGroupSize,
        int maxGroupSize,
        CostType costType,
        BigDecimal costAmount,
        PhysicalLevelDto physicalLevel,
        EnvironmentType environment,
        boolean corporateFriendly,
        boolean wheelchairAccessible,
        boolean dbsRequired,
        BigDecimal ratingAverage,
        int ratingCount,
        boolean favourited) {
}
