package com.giveday.dto;

import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.OrganisationType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Full organisation detail as seen by its own members (and platform administrators).
 * Carries fields a public visitor must never see, such as the raw contact details and
 * the verification history.
 */
public record OrganisationResponse(
        UUID id,
        String slug,
        String name,
        String description,
        String website,
        OrganisationType organisationType,
        String charityNumber,
        UUID logoMediaId,
        String publicEmail,
        String publicTelephone,
        boolean showPublicEmail,
        boolean showPublicTelephone,
        String addressLine1,
        String addressLine2,
        String city,
        String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        OrganisationStatus status,
        String verificationNotes,
        Instant verificationSubmittedAt,
        Instant verifiedAt,
        Instant rejectedAt,
        BigDecimal ratingAverage,
        int ratingCount,
        OrganisationRole callerRole,
        Instant createdAt,
        Instant updatedAt) {
}
