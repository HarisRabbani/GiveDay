package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.PlatformRole;
import com.giveday.dto.CurrentUserResponse;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.support.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Builds the view of the signed-in user that the frontend keeps in its auth context.
 *
 * <p>Lives in the service layer because it needs a transaction: {@code open-in-view} is
 * disabled, so the organisation behind each membership must be read while the session is
 * still open.
 */
@Service
public class CurrentUserService {

    private final AppUserRepository userRepository;
    private final OrganisationMemberRepository membershipRepository;

    public CurrentUserService(AppUserRepository userRepository,
                              OrganisationMemberRepository membershipRepository) {
        this.userRepository = userRepository;
        this.membershipRepository = membershipRepository;
    }

    @Transactional(readOnly = true)
    public CurrentUserResponse describe(UUID userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account"));

        Set<String> roles = user.getPlatformRoles().stream()
                .map(PlatformRole::name)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        List<CurrentUserResponse.OrganisationMembershipResponse> organisations =
                membershipRepository.findByUserIdAndStatus(userId, MembershipStatus.ACTIVE).stream()
                        .map(this::describeMembership)
                        .toList();

        return new CurrentUserResponse(user.getId(), user.getEmail(), user.getDisplayName(),
                user.getTelephone(), roles, user.isEmailVerified(), user.getStatus().name(),
                organisations);
    }

    private CurrentUserResponse.OrganisationMembershipResponse describeMembership(OrganisationMember member) {
        return new CurrentUserResponse.OrganisationMembershipResponse(
                member.getOrganisation().getId(),
                member.getOrganisation().getName(),
                member.getOrgRole().name(),
                member.getStatus().name(),
                member.getOrganisation().getStatus() == OrganisationStatus.VERIFIED);
    }
}
