package com.giveday.dto;

import com.giveday.domain.OrganisationType;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * An organisation as a visitor sees it.
 *
 * <p>Deliberately narrower than the member view. The email address and telephone number
 * are populated only where the organisation has explicitly chosen to publish each of them,
 * and members' details never appear at all.
 *
 * <p>{@code verified} is carried explicitly rather than inferred: although the public
 * endpoint only ever returns verified organisations to an outsider, a member previewing
 * their own unapproved profile receives this same shape and must not be shown a verified
 * badge they have not earned.
 */
public record PublicOrganisationResponse(
        UUID id,
        String slug,
        String name,
        String description,
        String website,
        OrganisationType organisationType,
        String charityNumber,
        boolean verified,
        UUID logoMediaId,
        List<OrganisationImageResponse> images,
        String publicEmail,
        String publicTelephone,
        String city,
        String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        BigDecimal ratingAverage,
        int ratingCount) {
}
