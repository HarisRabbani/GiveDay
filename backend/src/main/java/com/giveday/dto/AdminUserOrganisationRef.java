package com.giveday.dto;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationRole;

import java.util.UUID;

public record AdminUserOrganisationRef(
        UUID id,
        String name,
        OrganisationRole orgRole,
        MembershipStatus status) {
}
