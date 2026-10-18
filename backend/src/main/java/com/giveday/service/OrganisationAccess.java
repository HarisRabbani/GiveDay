package com.giveday.service;

import com.giveday.domain.OrganisationRole;

import java.util.UUID;

/**
 * Organisation-scoped authorisation checks.
 *
 * <p>Every endpoint that acts on behalf of an organisation goes through this, which is
 * what prevents a member of one organisation reaching another organisation's bookings,
 * opportunities or volunteers by guessing an identifier.
 */
public interface OrganisationAccess {

    /** True when the user is an ACTIVE member of the organisation. */
    boolean isMember(UUID userId, UUID organisationId);

    /** True when the user is an ACTIVE member holding the ADMIN organisation role. */
    boolean isAdmin(UUID userId, UUID organisationId);

    /** Throws 403 unless the user is an active member, or a platform administrator. */
    void requireMember(UUID userId, UUID organisationId);

    /** Throws 403 unless the user is an organisation admin, or a platform administrator. */
    void requireAdmin(UUID userId, UUID organisationId);

    /**
     * Throws 403 unless the organisation is VERIFIED. Used for the actions that are
     * reserved for verified organisations, such as browsing volunteer availability.
     */
    void requireVerified(UUID organisationId);

    /** The caller's role within the organisation, or empty if they are not a member. */
    java.util.Optional<OrganisationRole> roleOf(UUID userId, UUID organisationId);

    /** Organisations the user actively belongs to. */
    java.util.List<UUID> organisationIdsFor(UUID userId);
}
