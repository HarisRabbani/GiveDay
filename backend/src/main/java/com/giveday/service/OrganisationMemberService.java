package com.giveday.service;

import com.giveday.domain.AppUser;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.PlatformRole;
import com.giveday.dto.InviteMemberRequest;
import com.giveday.dto.OrganisationMemberResponse;
import com.giveday.dto.PageResponse;
import com.giveday.dto.UpdateMemberRequest;
import com.giveday.mapper.OrganisationMemberMapper;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.support.ApiException;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Managing who belongs to an organisation.
 *
 * <p>The rule that matters here is that an organisation can never be left without an
 * active administrator, which would make it unmanageable by anyone but a platform admin.
 */
@Service
public class OrganisationMemberService {

    private final OrganisationMemberRepository memberRepository;
    private final OrganisationRepository organisationRepository;
    private final AppUserRepository userRepository;
    private final OrganisationAccess access;
    private final OrganisationMemberMapper mapper;

    public OrganisationMemberService(OrganisationMemberRepository memberRepository,
                                     OrganisationRepository organisationRepository,
                                     AppUserRepository userRepository,
                                     OrganisationAccess access,
                                     OrganisationMemberMapper mapper) {
        this.memberRepository = memberRepository;
        this.organisationRepository = organisationRepository;
        this.userRepository = userRepository;
        this.access = access;
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<OrganisationMemberResponse> list(UUID userId, UUID organisationId, Pageable pageable) {
        access.requireMember(userId, organisationId);
        return PageResponse.of(memberRepository.findByOrganisationId(organisationId, pageable),
                mapper::toResponse);
    }

    /**
     * Invites an existing GiveDay account to the organisation. Inviting someone who has
     * no account is out of scope for V1 and is reported as such rather than silently
     * creating a shell account.
     */
    @Transactional
    public OrganisationMemberResponse invite(UUID userId, UUID organisationId, InviteMemberRequest request) {
        access.requireAdmin(userId, organisationId);
        Organisation organisation = organisationRepository.findById(organisationId)
                .orElseThrow(() -> ApiException.notFound("Organisation"));

        AppUser invitee = userRepository.findByEmailIgnoreCase(request.email())
                .orElseThrow(() -> ApiException.unprocessable("member.no_account",
                        "Nobody with that email address has a GiveDay account yet. "
                                + "Ask them to register first, then invite them."));

        memberRepository.findByOrganisationIdAndUserId(organisationId, invitee.getId())
                .ifPresent(existing -> {
                    throw ApiException.conflict("member.already_exists",
                            "That person is already part of this organisation");
                });

        OrganisationMember member = new OrganisationMember();
        member.setOrganisation(organisation);
        member.setUser(invitee);
        member.setOrgRole(request.orgRole() == null ? OrganisationRole.MEMBER : request.orgRole());
        member.setStatus(MembershipStatus.ACTIVE);
        memberRepository.save(member);

        invitee.getPlatformRoles().add(PlatformRole.ORGANISATION);
        return mapper.toResponse(member);
    }

    @Transactional
    public OrganisationMemberResponse update(UUID userId, UUID organisationId, UUID memberId,
                                             UpdateMemberRequest request) {
        access.requireAdmin(userId, organisationId);
        OrganisationMember member = requireMemberOf(organisationId, memberId);

        boolean losingAdmin = member.getOrgRole() == OrganisationRole.ADMIN
                && member.getStatus() == MembershipStatus.ACTIVE
                && (request.orgRole() == OrganisationRole.MEMBER
                    || (request.status() != null && request.status() != MembershipStatus.ACTIVE));
        if (losingAdmin) {
            requireAnotherActiveAdminExists(organisationId, memberId);
        }

        if (request.orgRole() != null) {
            member.setOrgRole(request.orgRole());
        }
        if (request.status() != null) {
            member.setStatus(request.status());
        }
        return mapper.toResponse(member);
    }

    @Transactional
    public void remove(UUID userId, UUID organisationId, UUID memberId) {
        access.requireAdmin(userId, organisationId);
        OrganisationMember member = requireMemberOf(organisationId, memberId);

        if (member.getOrgRole() == OrganisationRole.ADMIN && member.getStatus() == MembershipStatus.ACTIVE) {
            requireAnotherActiveAdminExists(organisationId, memberId);
        }
        // Kept as a REMOVED row rather than deleted, so historical attribution survives.
        member.setStatus(MembershipStatus.REMOVED);
    }

    private void requireAnotherActiveAdminExists(UUID organisationId, UUID excludingMemberId) {
        long remainingAdmins = memberRepository
                .countByOrganisationIdAndOrgRoleAndStatusAndIdNot(organisationId,
                        OrganisationRole.ADMIN, MembershipStatus.ACTIVE, excludingMemberId);
        if (remainingAdmins == 0) {
            throw ApiException.conflict("member.last_admin",
                    "This is the only administrator. Make somebody else an administrator first.");
        }
    }

    private OrganisationMember requireMemberOf(UUID organisationId, UUID memberId) {
        OrganisationMember member = memberRepository.findById(memberId)
                .orElseThrow(() -> ApiException.notFound("Member"));
        // Guards against acting on a membership belonging to a different organisation.
        if (!member.getOrganisation().getId().equals(organisationId)) {
            throw ApiException.notFound("Member");
        }
        return member;
    }
}
