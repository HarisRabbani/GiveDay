package com.giveday.dto;

import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.ScheduleType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Everything the opportunity detail page needs, in one response.
 *
 * <p>The page must let a visitor answer "where, when, how long, is there space, can three
 * of us go, what will we do, indoors or out, how physical, is it free, what do we need,
 * is there parking, is it accessible, who runs it, how do we book" without a second call,
 * so the structured fields are returned in full rather than summarised.
 *
 * <p>For anonymous and non-member callers the image list contains approved media only, and
 * the organisation's public email and telephone appear only where the organisation has
 * explicitly enabled them.
 */
public record OpportunityDetailResponse(
        UUID id,
        OrganisationSummaryDto organisation,
        String title,
        String summary,
        String description,
        String whatYouWillDo,
        String impactDescription,

        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        List<String> requiredSkills,
        List<String> optionalSkills,

        boolean corporateFriendly,
        ScheduleType scheduleType,
        EnvironmentType environment,
        PhysicalLevelDto physicalLevel,

        int minimumAge,
        boolean under18WithAdult,
        boolean dbsRequired,
        boolean trainingRequired,
        String trainingDetails,
        String equipmentProvided,
        String whatToBring,
        String whatWeProvide,
        String refreshmentsInfo,
        String toiletsInfo,

        String accessibilityInfo,
        boolean wheelchairAccessible,
        String parkingInfo,
        boolean parkingAvailable,
        String publicTransportInfo,
        boolean publicTransportNearby,
        boolean weatherDependent,

        String expensesInfo,
        boolean expensesCovered,
        CostType costType,
        BigDecimal costAmount,
        String costDescription,

        int minGroupSize,
        int maxGroupSize,
        int minNoticeDays,
        boolean contactViaPlatform,
        String publicEmail,
        String publicTelephone,

        String venueName,
        String addressLine1,
        String addressLine2,
        String city,
        String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        boolean remote,

        List<OpportunityImageResponse> images,
        UUID primaryImageMediaId,
        List<OpportunitySlotResponse> upcomingSlots,
        int upcomingSlotCount,

        BigDecimal ratingAverage,
        int ratingCount,
        boolean favourited,

        ModerationStatus moderationStatus,
        String moderationReason,
        Instant lastAvailabilityConfirmedAt,
        Instant publishedAt,
        Instant archivedAt,
        Instant createdAt,
        Instant updatedAt) {
}
