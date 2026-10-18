package com.giveday.dto;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationRole;

/** Either field may be omitted (null) to leave that attribute unchanged. */
public record UpdateMemberRequest(
        OrganisationRole orgRole,
        MembershipStatus status) {
}
