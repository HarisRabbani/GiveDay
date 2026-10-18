package com.giveday.service;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.security.CurrentUser;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The IDOR defence for every organisation-scoped resource: {@code isMember}/{@code isAdmin}
 * decide read/write eligibility, and {@code requireMember}/{@code requireAdmin} let a platform
 * administrator through even without a membership row, per {@link CurrentUser#isPlatformAdmin()}.
 */
@Service
public class OrganisationAccessService implements OrganisationAccess {

    private final OrganisationMemberRepository memberRepository;
    private final OrganisationRepository organisationRepository;
    private final CurrentUser currentUser;

    public OrganisationAccessService(OrganisationMemberRepository memberRepository,
                                     OrganisationRepository organisationRepository,
                                     CurrentUser currentUser) {
        this.memberRepository = memberRepository;
        this.organisationRepository = organisationRepository;
        this.currentUser = currentUser;
    }

    @Override
    public boolean isMember(UUID userId, UUID organisationId) {
        return memberRepository.findByOrganisationIdAndUserId(organisationId, userId)
                .map(member -> member.getStatus() == MembershipStatus.ACTIVE)
                .orElse(false);
    }

    @Override
    public boolean isAdmin(UUID userId, UUID organisationId) {
        return memberRepository.findByOrganisationIdAndUserId(organisationId, userId)
                .map(member -> member.getStatus() == MembershipStatus.ACTIVE
                        && member.getOrgRole() == OrganisationRole.ADMIN)
                .orElse(false);
    }

    @Override
    public void requireMember(UUID userId, UUID organisationId) {
        if (isMember(userId, organisationId) || currentUser.isPlatformAdmin()) {
            return;
        }
        throw ApiException.forbidden("You are not a member of this organisation");
    }

    @Override
    public void requireAdmin(UUID userId, UUID organisationId) {
        if (isAdmin(userId, organisationId) || currentUser.isPlatformAdmin()) {
            return;
        }
        throw ApiException.forbidden("You are not an administrator of this organisation");
    }

    @Override
    public void requireVerified(UUID organisationId) {
        Organisation organisation = organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));
        if (organisation.getStatus() != OrganisationStatus.VERIFIED) {
            throw ApiException.forbidden("This organisation is not verified");
        }
    }

    @Override
    public Optional<OrganisationRole> roleOf(UUID userId, UUID organisationId) {
        return memberRepository.findByOrganisationIdAndUserId(organisationId, userId)
                .filter(member -> member.getStatus() == MembershipStatus.ACTIVE)
                .map(OrganisationMember::getOrgRole);
    }

    @Override
    public List<UUID> organisationIdsFor(UUID userId) {
        return memberRepository.findByUserIdAndStatus(userId, MembershipStatus.ACTIVE).stream()
                .map(member -> member.getOrganisation().getId())
                .toList();
    }
}
