package com.giveday.dto;

import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.OrganisationType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Everything an administrator needs to decide on an organisation, in one response. */
public record AdminOrganisationResponse(
        UUID id,
        String name,
        String slug,
        OrganisationType organisationType,
        String charityNumber,
        String website,
        String description,
        String publicEmail,
        String publicTelephone,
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
        long adminCount,
        Instant createdAt,
        Instant updatedAt) {
}
