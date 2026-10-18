package com.giveday.mapper;

import com.giveday.domain.OrganisationMember;
import com.giveday.dto.OrganisationMemberResponse;
import org.springframework.stereotype.Component;

@Component
public class OrganisationMemberMapper {

    public OrganisationMemberResponse toResponse(OrganisationMember member) {
        return new OrganisationMemberResponse(
                member.getId(),
                member.getUser().getId(),
                member.getUser().getDisplayName(),
                member.getUser().getEmail(),
                member.getOrgRole(),
                member.getStatus(),
                member.getCreatedAt());
    }
}
