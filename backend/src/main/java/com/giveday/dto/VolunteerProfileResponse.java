package com.giveday.dto;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * The volunteer's own profile.
 *
 * <p>Returned only to the account holder, which is why it may carry the email address and
 * telephone number. The view organisations get through volunteer discovery is
 * {@link VolunteerSummaryDto}, which carries a display name and nothing else.
 *
 * <p>Location is deliberately coarse: a town, a postcode area, and approximate coordinates.
 */
public record VolunteerProfileResponse(
        UUID userId,
        String displayName,
        String email,
        String telephone,
        String homeTown,
        String postcodeArea,
        BigDecimal latitude,
        BigDecimal longitude,
        int travelRadiusKm,
        String bio,
        String skills,
        String accessibilityNotes,
        boolean discoverable,
        boolean shareContactWithVerified,
        boolean participateInReputation,
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes) {
}
