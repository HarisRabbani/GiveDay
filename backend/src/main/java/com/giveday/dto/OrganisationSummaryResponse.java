package com.giveday.dto;

import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;

import java.util.UUID;

/** One row of "my organisations" — enough to list and link through, no more. */
public record OrganisationSummaryResponse(
        UUID id,
        String slug,
        String name,
        UUID logoMediaId,
        OrganisationStatus status,
        OrganisationRole callerRole) {
}
