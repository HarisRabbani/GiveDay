package com.giveday.repository;

import com.giveday.domain.MembershipStatus;
import com.giveday.domain.OrganisationMember;
import com.giveday.domain.OrganisationRole;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OrganisationMemberRepository extends JpaRepository<OrganisationMember, UUID> {

    Optional<OrganisationMember> findByOrganisationIdAndUserId(UUID organisationId, UUID userId);

    List<OrganisationMember> findByUserIdAndStatus(UUID userId, MembershipStatus status);

    List<OrganisationMember> findByUserId(UUID userId);

    Page<OrganisationMember> findByOrganisationId(UUID organisationId, Pageable pageable);

    List<OrganisationMember> findByOrganisationIdAndStatus(UUID organisationId, MembershipStatus status);

    long countByOrganisationIdAndOrgRoleAndStatus(UUID organisationId, OrganisationRole orgRole,
                                                  MembershipStatus status);

    /**
     * Counts the organisation's other active administrators, used to stop the last one
     * being demoted or removed and leaving the organisation unmanageable.
     */
    long countByOrganisationIdAndOrgRoleAndStatusAndIdNot(UUID organisationId, OrganisationRole orgRole,
                                                          MembershipStatus status, UUID excludedId);
}
