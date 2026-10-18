package com.giveday.dto;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationRole;

import java.time.Instant;
import java.util.UUID;

public record OrganisationMemberResponse(
        UUID id,
        UUID userId,
        String displayName,
        String email,
        OrganisationRole orgRole,
        MembershipStatus status,
        Instant createdAt) {
}
