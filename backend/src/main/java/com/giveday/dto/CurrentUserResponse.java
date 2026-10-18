package com.giveday.dto;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The shape the frontend authenticates every page load against. Field names and
 * nesting are load bearing - do not rename without checking {@code src/api} first.
 */
public record CurrentUserResponse(
        UUID id,
        String email,
        String displayName,
        String telephone,
        Set<String> roles,
        boolean emailVerified,
        String status,
        List<OrganisationMembershipResponse> organisations) {

    public record OrganisationMembershipResponse(
            UUID id,
            String name,
            String role,
            String status,
            boolean verified) {
    }
}
